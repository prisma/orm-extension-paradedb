#!/usr/bin/env node
/**
 * Packs each published package the way `pnpm publish` would, and checks the tarball an application would install:
 *
 * - its `package.json` holds no `workspace:` or `catalog:` specifier, which only pnpm inside this workspace understands;
 * - every `exports` target is in the tarball;
 * - every package that the shipped JavaScript and declaration files import is in `dependencies` or `peerDependencies` (an application never installs `devDependencies`), and one without types of its own has its `@types/*` package there too.
 *
 * Run it after `pnpm build`. The tarballs go to `.pack/`, which git ignores.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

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

function checkPackage(root, directory, packDirectory) {
  const packageDirectory = join(root, directory);
  const before = new Set(readdirSync(packDirectory));
  execFileSync('pnpm', ['pack', '--pack-destination', packDirectory], {
    cwd: packageDirectory,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const tarball = readdirSync(packDirectory).find(
    (name) => name.endsWith('.tgz') && !before.has(name),
  );
  if (tarball === undefined) return [`${directory}: pnpm pack wrote no tarball`];
  const tarballPath = join(packDirectory, tarball);
  const extracted = join(packDirectory, tarball.replace(/\.tgz$/, ''));
  mkdirSync(extracted, { recursive: true });
  execFileSync('tar', ['-xzf', tarballPath, '-C', extracted]);
  const listing = execFileSync('tar', ['-tzf', tarballPath], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => line.replace(/^package\//, ''));
  const manifest = JSON.parse(readFileSync(join(extracted, 'package', 'package.json'), 'utf8'));
  const codeFiles = new Map(
    listing
      .filter((file) => CODE_FILE.test(file))
      .map((file) => [file, readFileSync(join(extracted, 'package', file), 'utf8')]),
  );
  return [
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

function publishedPackageDirectories(root) {
  return readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/${entry.name}`)
    .filter(
      (directory) =>
        JSON.parse(readFileSync(join(root, directory, 'package.json'), 'utf8')).private !== true,
    );
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const packDirectory = join(root, '.pack');
  rmSync(packDirectory, { recursive: true, force: true });
  mkdirSync(packDirectory);
  const directories = publishedPackageDirectories(root);
  const problems = directories.flatMap((directory) => checkPackage(root, directory, packDirectory));
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s) in the packed tarballs`);
    process.exit(1);
  }
  console.error(`The packed tarballs of ${directories.join(', ')} are installable.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
