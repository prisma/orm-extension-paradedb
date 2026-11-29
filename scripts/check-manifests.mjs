#!/usr/bin/env node
/**
 * Checks the workspace's manifests, its install settings and its lockfile against the rules that keep this repository on what npm has, and keep the published package installable and verifiable.
 *
 * Every manifest names no `@internal/*` or `@repo/*` package (the Prisma ORM repository's private packages, which npm would be asked for), and names each `@prisma/orm-*` package at the version the published package develops against.
 *
 * The published package declares the root manifest's `license` and a `repository` equal to the root manifest's with its own directory (npm's provenance check compares it with the repository that publishes), the optional TypeScript peer `>=5.9`, and the `prisma-orm-extension` keyword. Its `@prisma/orm-*` entries follow the prisma-8 skill's extension-upgrade flow: none under `dependencies` or `optionalDependencies`; on a version that takes the exact-pin rule (a pre-release of 8.0.0, or an ORM development build such as `8.0.1-dev.3`), every entry the one exact version and each peer also a development dependency; on a release, each development dependency a tilde on the release it builds against and each peer a caret or a tilde that accepts it. Another workspace member names each ORM package at the development version, or at a range that accepts it.
 *
 * The install is the one npm gives: the lockfile resolves each `@prisma/orm-*` package to one version, from the registry; no override, package extension, patch, pnpmfile or `.npmrc` registry changes an `@prisma/orm-*` package, except `prisma>@prisma/orm-*` overrides for the `prisma` CLI's own copy. Each of those equals the version the published package installs, is present whenever the installed CLI depends on another version, and goes once it does not. DEVELOPING.md says why they exist.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  publishedPackage,
  readJson,
  readWorkspaceYaml,
  repositoryRoot,
  repositoryUrl,
  workspaceManifests,
} from './workspace.mjs';

const TYPESCRIPT_PEER = '>=5.9';
const KEYWORD = 'prisma-orm-extension';
const PRIVATE_SCOPES = ['@internal/', '@repo/'];
const ORM_SCOPE = '@prisma/orm-';
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
const CLI_OVERRIDE = /^prisma>(@prisma\/orm-[^@>]+)$/;
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

function dependencyEntries(manifest) {
  return DEPENDENCY_FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {}).map(([name, spec]) => ({ field, name, spec })),
  );
}

function ormPackages(self) {
  return (name) => name.startsWith(ORM_SCOPE) && name !== self;
}

export function parseVersion(text) {
  const match = VERSION.exec(text);
  if (match === null) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] === undefined ? [] : match[4].split('.'),
  };
}

function compareIdentifiers(a, b) {
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b);
  if (numeric.test(a)) return -1;
  if (numeric.test(b)) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareVersions(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    return b.prerelease.length - a.prerelease.length;
  }
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    if (a.prerelease[i] === undefined) return -1;
    if (b.prerelease[i] === undefined) return 1;
    const order = compareIdentifiers(a.prerelease[i], b.prerelease[i]);
    if (order !== 0) return order;
  }
  return 0;
}

/** Whether a caret or tilde range accepts a version, by npm's rules: a prerelease only on the range's own major, minor and patch. */
export function rangeAccepts(range, versionText) {
  const operator = range[0];
  const base = parseVersion(range.slice(1));
  const version = parseVersion(versionText);
  if ((operator !== '^' && operator !== '~') || base === null || version === null) return false;
  if (compareVersions(version, base) < 0) return false;
  if (
    version.prerelease.length > 0 &&
    !(
      base.prerelease.length > 0 &&
      version.major === base.major &&
      version.minor === base.minor &&
      version.patch === base.patch
    )
  ) {
    return false;
  }
  if (version.major !== base.major) return false;
  return operator === '^' || version.minor === base.minor;
}

/**
 * Whether `spec` takes the exact-pin rule: a pre-release of 8.0.0 (the release candidates and their old-style development builds) or an ORM development build of any release, such as `8.0.1-dev.3`. Each package of such a build accepts the others only at that exact version.
 */
export function takesExactPin(spec) {
  const version = parseVersion(spec.replace(/^[\^~]/, ''));
  if (version === null) return /(^|[^\d])8\.0\.0-|-dev\./.test(spec);
  const isPrereleaseOfEight =
    version.major === 8 &&
    version.minor === 0 &&
    version.patch === 0 &&
    version.prerelease.length > 0;
  return isPrereleaseOfEight || version.prerelease.includes('dev');
}

export function privatePackageProblems(manifest) {
  return dependencyEntries(manifest)
    .filter(({ name }) => PRIVATE_SCOPES.some((scope) => name.startsWith(scope)))
    .map(
      ({ field, name }) =>
        `${field} names ${name}, a private package of the Prisma ORM repository; use its published @prisma/orm-* entrypoint`,
    );
}

function acceptsDevelopmentVersion(spec, development) {
  if (development === undefined) return false;
  if (spec === development) return true;
  const version = development.replace(/^[~^]/, '');
  return !takesExactPin(version) && rangeAccepts(spec, version);
}

export function ormVersionProblems(manifest, developmentVersions, self) {
  const isOrm = ormPackages(self);
  return dependencyEntries(manifest)
    .filter(({ field, name }) => field !== 'peerDependencies' && isOrm(name))
    .filter(({ name, spec }) => !acceptsDevelopmentVersion(spec, developmentVersions[name]))
    .map(({ field, name, spec }) =>
      developmentVersions[name] === undefined
        ? `${field} names ${name}, which the published package does not list as a development dependency`
        : `${field} names ${name}@${spec}, but the published package develops against ${developmentVersions[name]}`,
    );
}

function ormEntryProblems(manifest) {
  const isOrm = ormPackages(manifest.name);
  const problems = [];
  for (const field of ['dependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[field] ?? {}).filter(isOrm)) {
      problems.push(
        `${field} names ${name}: an ORM package is a peer dependency, or a development dependency alone if only the tests use it, so that an application has one copy`,
      );
    }
  }
  const peers = Object.entries(manifest.peerDependencies ?? {}).filter(([name]) => isOrm(name));
  const development = Object.entries(manifest.devDependencies ?? {}).filter(([name]) =>
    isOrm(name),
  );
  for (const [name, peer] of peers) {
    if (manifest.devDependencies?.[name] === undefined) {
      problems.push(`peer ${name} is not also a development dependency`);
    }
    const dev = manifest.devDependencies?.[name];
    if (takesExactPin(peer) || (dev !== undefined && takesExactPin(dev))) {
      if (parseVersion(peer) === null) {
        problems.push(
          `peer ${name}@${peer} must be one exact version on the 8.0 release candidates and on development builds: a range of them can be satisfied by another one`,
        );
      } else if (dev !== undefined && dev !== peer) {
        problems.push(
          `peer ${name}@${peer} differs from its development dependency ${dev}; on the 8.0 release candidates and on development builds both are the same exact version`,
        );
      }
    } else if (dev !== undefined && !rangeAccepts(peer, dev.slice(1))) {
      problems.push(
        `peer ${name}@${peer} must be a caret or a tilde that accepts the development dependency ${dev}`,
      );
    }
  }
  for (const [name, dev] of development) {
    if (takesExactPin(dev)) {
      if (parseVersion(dev) === null) {
        problems.push(`development dependency ${name}@${dev} must be one exact version`);
      }
    } else if (!(dev.startsWith('~') && parseVersion(dev.slice(1)) !== null)) {
      problems.push(
        `development dependency ${name}@${dev} must be a tilde on the release it builds against, such as ~8.0.1, so that the tests run against that release`,
      );
    }
  }
  const releaseCandidates = new Set(
    [...peers, ...development].map(([, spec]) => spec).filter((spec) => takesExactPin(spec)),
  );
  if (releaseCandidates.size > 1) {
    problems.push(
      `the ORM packages name more than one release candidate or development build (${[...releaseCandidates].join(', ')}); every entry moves to the same one`,
    );
  }
  return problems;
}

export function publishedPackageProblems(manifest, directory, expectedRepositoryUrl, license) {
  const problems = [];
  if (typeof license !== 'string' || manifest.license !== license) {
    problems.push(
      `"license" is ${JSON.stringify(manifest.license)}, expected the root package.json's ${JSON.stringify(license)}`,
    );
  }
  const repository = manifest.repository;
  if (
    typeof repository !== 'object' ||
    repository === null ||
    repository.type !== 'git' ||
    repository.url !== expectedRepositoryUrl ||
    repository.directory !== directory
  ) {
    problems.push(
      `"repository" is ${JSON.stringify(repository)}, expected { "type": "git", "url": "${expectedRepositoryUrl}", "directory": "${directory}" }`,
    );
  }
  if (
    manifest.peerDependencies?.typescript !== TYPESCRIPT_PEER ||
    manifest.peerDependenciesMeta?.typescript?.optional !== true
  ) {
    problems.push(`TypeScript must be an optional peer dependency at "${TYPESCRIPT_PEER}"`);
  }
  if (!(manifest.keywords ?? []).includes(KEYWORD)) {
    problems.push(`"keywords" must include "${KEYWORD}"`);
  }
  return [...problems, ...ormEntryProblems(manifest)];
}

/**
 * The overrides of the `prisma` CLI's own `@prisma/orm-*` dependencies. `installed` maps each ORM package to the version the published package installs; `cliDependencies` is the installed CLI's `dependencies`.
 */
export function cliOverrideProblems(overrides, peers, cliDependencies, installed) {
  const problems = [];
  for (const [key, version] of Object.entries(overrides)) {
    const match = CLI_OVERRIDE.exec(key);
    if (match === null) {
      if (key.includes(ORM_SCOPE) || String(version).includes(ORM_SCOPE)) {
        problems.push(
          `override ${key} changes an ORM package, which an application's install would not; only prisma>@prisma/orm-* overrides for the CLI's own copy are allowed`,
        );
      }
      continue;
    }
    const name = match[1];
    if (peers[name] === undefined) {
      problems.push(
        `override ${key} names a package the published package does not take as a peer`,
      );
      continue;
    }
    if (version !== installed[name]) {
      problems.push(
        `override ${key} is ${version}, but the published package installs ${installed[name] ?? '(nothing)'}`,
      );
    }
    if (cliDependencies[name] === installed[name]) {
      problems.push(
        `override ${key} is no longer needed: the installed prisma CLI already depends on ${name}@${installed[name]}; remove it`,
      );
    }
  }
  for (const [name, version] of Object.entries(cliDependencies)) {
    if (peers[name] === undefined || installed[name] === undefined) continue;
    if (version !== installed[name] && overrides[`prisma>${name}`] === undefined) {
      problems.push(
        `the prisma CLI depends on ${name}@${version}, and the published package installs ${installed[name]}: add the override "prisma>${name}": ${installed[name]}, or the CLI writes files in its own copy's format`,
      );
    }
  }
  return problems;
}

function touchesOrmPackage(key) {
  return key.includes(ORM_SCOPE) || /^prisma(@|$)/.test(key);
}

export function installSettingProblems({ workspace, manifests, pnpmfileExists, npmrc, lockfile }) {
  const problems = [];
  for (const [source, patches] of [
    ['pnpm-workspace.yaml', workspace.patchedDependencies],
    ['pnpm-lock.yaml', lockfile?.patchedDependencies],
  ]) {
    for (const key of Object.keys(patches ?? {}).filter(touchesOrmPackage)) {
      problems.push(
        `${source}: patchedDependencies ${key} changes the code of an ORM package, which an application installs unpatched`,
      );
    }
  }
  for (const line of (npmrc ?? '').split(/\r?\n/)) {
    if (/^\s*(@prisma:)?registry\s*=/.test(line)) {
      problems.push(
        `.npmrc: "${line.trim()}" can install the ORM packages from another registry than the one applications use`,
      );
    }
  }
  for (const [key, value] of Object.entries(workspace.packageExtensions ?? {})) {
    if (key.includes(ORM_SCOPE) || JSON.stringify(value).includes(ORM_SCOPE)) {
      problems.push(`pnpm-workspace.yaml: packageExtensions ${key} changes an ORM package`);
    }
  }
  for (const { directory, manifest } of manifests) {
    if (manifest.pnpm !== undefined || manifest.overrides !== undefined) {
      problems.push(
        `${directory}/package.json: install settings belong in pnpm-workspace.yaml, where this check reads them`,
      );
    }
  }
  if (pnpmfileExists) {
    problems.push('.pnpmfile.cjs can change what is installed without this check seeing it');
  }
  return problems;
}

function lockfilePackageName(key) {
  const at = key.indexOf('@', 1);
  return { name: key.slice(0, at), version: key.slice(at + 1).replace(/\(.*$/, '') };
}

export function lockfileProblems(lockfile, self) {
  const isOrm = ormPackages(self);
  const versions = new Map();
  const problems = [];
  for (const [key, entry] of Object.entries(lockfile.packages ?? {})) {
    const { name, version } = lockfilePackageName(key);
    if (!isOrm(name)) continue;
    versions.set(name, [...(versions.get(name) ?? []), version]);
    const resolution = entry?.resolution ?? {};
    const fromRegistry =
      typeof resolution.integrity === 'string' &&
      resolution.tarball === undefined &&
      resolution.directory === undefined &&
      resolution.repo === undefined &&
      resolution.type === undefined;
    if (!fromRegistry) {
      problems.push(
        `pnpm-lock.yaml: ${name}@${version} does not come from the registry: ${JSON.stringify(resolution)}`,
      );
    }
  }
  for (const [name, found] of versions) {
    if (found.length > 1) {
      problems.push(
        `pnpm-lock.yaml: ${name} resolves to ${found.length} versions (${found.join(', ')}); an application has one copy of each ORM package`,
      );
    }
  }
  return problems;
}

function installedVersions(packageDirectory, names) {
  return Object.fromEntries(
    names.flatMap((name) => {
      const path = join(packageDirectory, 'node_modules', name, 'package.json');
      return existsSync(path) ? [[name, readJson(path).version]] : [];
    }),
  );
}

export function checkWorkspace(root) {
  const manifests = workspaceManifests(root);
  const extension = publishedPackage(root);
  const self = extension.manifest.name;
  const isOrm = ormPackages(self);
  const developmentVersions = Object.fromEntries(
    Object.entries(extension.manifest.devDependencies ?? {}).filter(([name]) => isOrm(name)),
  );
  const problems = manifests.flatMap(({ directory, manifest }) =>
    [
      ...privatePackageProblems(manifest),
      ...ormVersionProblems(manifest, developmentVersions, self),
      ...(directory === extension.directory
        ? publishedPackageProblems(
            manifest,
            directory,
            repositoryUrl(root),
            manifests[0].manifest.license,
          )
        : []),
    ].map((problem) => `${directory}/package.json: ${problem}`),
  );
  const workspace = readWorkspaceYaml(root);
  const lockfile = parse(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'));
  const npmrcPath = join(root, '.npmrc');
  problems.push(
    ...installSettingProblems({
      workspace,
      manifests,
      pnpmfileExists: existsSync(join(root, '.pnpmfile.cjs')),
      npmrc: existsSync(npmrcPath) ? readFileSync(npmrcPath, 'utf8') : undefined,
      lockfile,
    }),
  );
  const packageDirectory = join(root, extension.directory);
  const cliManifest = readJson(join(packageDirectory, 'node_modules', 'prisma', 'package.json'));
  const installed = installedVersions(packageDirectory, Object.keys(developmentVersions));
  problems.push(
    ...cliOverrideProblems(
      workspace.overrides ?? {},
      extension.manifest.peerDependencies ?? {},
      cliManifest.dependencies ?? {},
      installed,
    ).map((problem) => `pnpm-workspace.yaml: ${problem}`),
  );
  problems.push(...lockfileProblems(lockfile, self));
  problems.push(
    ...cliOverrideProblems(
      lockfile.overrides ?? {},
      extension.manifest.peerDependencies ?? {},
      cliManifest.dependencies ?? {},
      installed,
    )
      .filter((problem) => problem.startsWith('override'))
      .map((problem) => `pnpm-lock.yaml: ${problem}`),
  );
  return [...new Set(problems)];
}

function main() {
  const problems = checkWorkspace(repositoryRoot);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(`\n${problems.length} manifest problem(s)`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
