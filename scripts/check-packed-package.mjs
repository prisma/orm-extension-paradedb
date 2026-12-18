#!/usr/bin/env node
/**
 * Packs each published package the way `pnpm publish` would, and checks the tarball an application would install:
 *
 * - its `package.json` holds no `workspace:` or `catalog:` specifier, which only pnpm inside this workspace understands;
 * - every `exports` target is in the tarball;
 * - every package that the shipped JavaScript and declaration files import is in `dependencies` or `peerDependencies` (an application never installs `devDependencies`), and one without types of its own has its `@types/*` package there too.
 *
 * With `--for-publish`, it also refuses what must never reach npm: an `@prisma/orm-*` entry that names a development build (`-dev.`); any override of the `prisma` CLI's dependencies in `pnpm-workspace.yaml`, which an application installing the package would not have; before release 8.0, a version that differs from the release candidate its peers name; and a version that is published already, or that does not sort above every version the registry has for the package apart from development builds. The publish workflow runs it so.
 *
 * Run it after `pnpm build`. The tarballs go to `.pack/`, which git ignores.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { registryVersions } from './registry.mjs';
import { compareVersions, parseVersion } from './versions.mjs';
import { publishedPackages, readWorkspaceYaml, repositoryRoot } from './workspace.mjs';

const SHIPPED_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];
const ALL_FIELDS = [...SHIPPED_FIELDS, 'devDependencies'];
const CODE_FILE = /\.(?:m|c)?js$|\.d\.(?:m|c)?ts$/;
const DECLARATION_FILE = /\.d\.(?:m|c)?ts$/;
const NODE_BUILTINS = new Set(builtinModules);

export function protocolLeaks(manifest) {
  return ALL_FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {})
      .filter(([, spec]) => spec.startsWith('workspace:') || spec.startsWith('catalog:'))
      .map(([name, spec]) => `${field} ${name}: "${spec}" does not resolve outside this workspace`),
  );
}

function exportTargets(exports) {
  if (typeof exports === 'string') return [exports];
  if (exports === null || typeof exports !== 'object') return [];
  return Object.values(exports).flatMap(exportTargets);
}

export function missingExportTargets(manifest, files) {
  const shipped = new Set(files);
  return exportTargets(manifest.exports)
    .map((target) => target.replace(/^\.\//, ''))
    .filter((target) => !shipped.has(target))
    .map((target) => `exports names ${target}, which the tarball does not contain`);
}

export function packageNameOf(specifier) {
  if (/^[./#]/.test(specifier) || specifier.startsWith('node:') || specifier === '') return null;
  const segments = specifier.split('/');
  const name = specifier.startsWith('@') ? `${segments[0]}/${segments[1]}` : segments[0];
  return NODE_BUILTINS.has(name) ? null : name;
}

export function importedPackages(source) {
  const info = ts.preProcessFile(source, true, true);
  return [...info.importedFiles, ...info.typeReferenceDirectives]
    .map(({ fileName }) => packageNameOf(fileName))
    .filter((name) => name !== null);
}

function typesPackageOf(name) {
  return name.startsWith('@') ? `@types/${name.slice(1).replace('/', '__')}` : `@types/${name}`;
}

export function undeclaredImports({ manifest, files, shipsOwnTypes }) {
  const declared = new Set(SHIPPED_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {})));
  const problems = new Set();
  for (const [file, source] of files) {
    for (const name of importedPackages(source)) {
      if (name === manifest.name) continue;
      if (!declared.has(name)) {
        problems.add(`${file} imports ${name}, which is not a dependency or a peer dependency`);
      } else if (
        DECLARATION_FILE.test(file) &&
        shipsOwnTypes(name) === false &&
        !declared.has(typesPackageOf(name))
      ) {
        problems.add(
          `${file} imports ${name}, which has no types, and ${typesPackageOf(name)} is not declared`,
        );
      }
    }
  }
  return [...problems];
}

function containsDeclarations(directory, depth = 0) {
  if (depth > 4 || !existsSync(directory)) return false;
  return readdirSync(directory, { withFileTypes: true }).some((entry) => {
    if (entry.name === 'node_modules') return false;
    if (entry.isDirectory()) return containsDeclarations(join(directory, entry.name), depth + 1);
    return DECLARATION_FILE.test(entry.name);
  });
}

/** A development build, such as `8.0.0-rc.9-dev.13`, which the Prisma ORM repository published under the `dev` tag. Its `9-dev` identifier sorts above every number, so such a build sorts above every later release candidate, and the order check leaves it out. */
function isDevelopmentBuild(version) {
  return version.includes('-dev.');
}

/** The version must not be published already, and must sort above every version the registry has apart from development builds, so that the update tools users run offer it. */
export function versionProblems(version, registryVersions) {
  const mine = parseVersion(version);
  if (mine === null) return [`version ${version} is not a version`];
  if (registryVersions.includes(version)) {
    return [
      `version ${version} is published already. Raise the version in the package's package.json`,
    ];
  }
  const higher = registryVersions
    .filter((published) => !isDevelopmentBuild(published))
    .map((published) => ({ published, parsed: parseVersion(published) }))
    .filter(({ parsed }) => parsed !== null && compareVersions(parsed, mine) >= 0)
    .map(({ published }) => published);
  if (higher.length === 0) return [];
  const highest = higher.sort((a, b) => compareVersions(parseVersion(b), parseVersion(a)))[0];
  return [
    `version ${version} does not sort above ${highest}, which the registry already has: no update would reach it, or it is published already. Raise the version in the package's package.json above ${highest}`,
  ];
}

export function publishProblems(manifest, overrides) {
  const problems = SHIPPED_FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {})
      .filter(([name, spec]) => name.startsWith('@prisma/orm-') && spec.includes('-dev.'))
      .map(
        ([name, spec]) =>
          `${field} ${name}@${spec} names a development build, which is never published. Move every @prisma/orm-* entry to a release with the upgrade flow (CONTRIBUTING.md, "Upgrading to a new Prisma ORM release")`,
      ),
  );
  for (const key of Object.keys(overrides)) {
    if (key.startsWith('prisma>') || key.includes('>@prisma/orm-')) {
      problems.push(
        `pnpm-workspace.yaml overrides ${key}: the package was built and tested with a CLI that an application does not get. Move the catalog's prisma to a release that depends on the same toolchain, and delete the override`,
      );
    }
  }
  return [...problems, ...releaseCandidateVersionProblems(manifest)];
}

/** Before release 8.0 the version is the ORM release candidate it is built for, because an application lists every Prisma package at that one version and picks this one by its number. */
export function releaseCandidateVersionProblems(manifest) {
  if (!/^8\.0\.0-rc\.\d+$/.test(manifest.version ?? '')) return [];
  const mismatched = Object.entries(manifest.peerDependencies ?? {}).filter(
    ([name, spec]) => name.startsWith('@prisma/orm-') && spec !== manifest.version,
  );
  return mismatched.length === 0
    ? []
    : [
        `version ${manifest.version} must equal the release candidate its peers name (${mismatched.map(([name, spec]) => `${name}@${spec}`).join(', ')}): an application lists every Prisma package at one version`,
      ];
}

/** Packs the package in `directory` into `packDirectory` and returns the tarball's path, its file list and its manifest. */
export function packPackage(root, directory, packDirectory) {
  const packageDirectory = join(root, directory);
  const before = new Set(readdirSync(packDirectory));
  execFileSync('pnpm', ['pack', '--pack-destination', packDirectory], {
    cwd: packageDirectory,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const tarball = readdirSync(packDirectory).find(
    (name) => name.endsWith('.tgz') && !before.has(name),
  );
  if (tarball === undefined) throw new Error(`${directory}: pnpm pack wrote no tarball`);
  const tarballPath = join(packDirectory, tarball);
  const extracted = join(packDirectory, tarball.replace(/\.tgz$/, ''));
  mkdirSync(extracted, { recursive: true });
  execFileSync('tar', ['-xzf', tarballPath, '-C', extracted]);
  const listing = execFileSync('tar', ['-tzf', tarballPath], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => line.replace(/^package\//, ''));
  const manifest = JSON.parse(readFileSync(join(extracted, 'package', 'package.json'), 'utf8'));
  return { tarball, tarballPath, extracted, listing, manifest };
}

function checkPackage(root, directory, packDirectory, forPublish) {
  const packageDirectory = join(root, directory);
  const { tarball, extracted, listing, manifest } = packPackage(root, directory, packDirectory);
  const codeFiles = new Map(
    listing
      .filter((file) => CODE_FILE.test(file))
      .map((file) => [file, readFileSync(join(extracted, 'package', file), 'utf8')]),
  );
  return [
    ...(forPublish
      ? [
          ...publishProblems(manifest, readWorkspaceYaml(root).overrides ?? {}),
          ...versionProblems(manifest.version, registryVersions(manifest.name)),
        ]
      : []),
    ...protocolLeaks(manifest),
    ...missingExportTargets(manifest, listing),
    ...undeclaredImports({
      manifest,
      files: codeFiles,
      shipsOwnTypes: (name) => {
        const installed = join(packageDirectory, 'node_modules', name);
        return existsSync(installed) ? containsDeclarations(installed) : null;
      },
    }),
  ].map((problem) => `${tarball}: ${problem}`);
}

export function freshPackDirectory(root) {
  const packDirectory = join(root, '.pack');
  rmSync(packDirectory, { recursive: true, force: true });
  mkdirSync(packDirectory);
  return packDirectory;
}

/** Under GitHub Actions, each problem is its own error annotation in the run's summary. Workflow commands are read from standard output. */
export function annotated(problem, githubActions = process.env.GITHUB_ACTIONS === 'true') {
  return githubActions ? `::error::${problem}` : problem;
}

function report(problem) {
  if (process.env.GITHUB_ACTIONS === 'true') console.log(annotated(problem));
  else console.error(problem);
}

function main() {
  const root = repositoryRoot;
  const forPublish = process.argv.includes('--for-publish');
  const packDirectory = freshPackDirectory(root);
  const directories = publishedPackages(root).map(({ directory }) => directory);
  const problems = directories.flatMap((directory) =>
    checkPackage(root, directory, packDirectory, forPublish),
  );
  for (const problem of problems) report(problem);
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s) in the packed tarballs`);
    process.exit(1);
  }
  console.error(`The packed tarballs of ${directories.join(', ')} are installable.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
