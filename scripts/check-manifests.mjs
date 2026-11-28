#!/usr/bin/env node
/**
 * Checks every manifest in the workspace against the rules that keep this repository on what npm has, and keeps the published package installable and verifiable.
 *
 * Every manifest:
 * - names no `@internal/*` or `@repo/*` package. Those are the Prisma ORM repository's private packages; outside it, the package manager would look them up on the public registry.
 * - names the same version for each `@prisma/orm-*` package as the published package's development dependencies, so the workspace has one copy of each.
 *
 * Each published package (not `"private": true`):
 * - declares `"license": "Apache-2.0"`, and `repository` as this repository with its own directory, which npm's provenance check compares with the repository that publishes it.
 * - declares the optional TypeScript peer, `>=5.9`.
 * - has the `prisma-orm-extension` keyword.
 * - names each `@prisma/orm-*` peer at the version its development dependency names, and exactly while that version is a prerelease of 8.0.
 *
 * `overrides` in `pnpm-workspace.yaml` for the `prisma` CLI's own dependencies (`prisma>@prisma/orm-*`) must equal the published package's peer version, and must go once the installed `prisma` already depends on that version. DEVELOPING.md says why they exist.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_URL = 'https://github.com/prisma/orm-extension-paradedb.git';
const LICENSE = 'Apache-2.0';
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
const WORKSPACE_FOLDERS = ['packages', 'examples'];
const CLI_OVERRIDE = /^prisma>(@prisma\/orm-[^@]+)$/;

function dependencyEntries(manifest) {
  return DEPENDENCY_FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {}).map(([name, spec]) => ({ field, name, spec })),
  );
}

function isOrmPackage(name) {
  return name.startsWith(ORM_SCOPE) && !name.startsWith('@prisma/orm-extension-');
}

export function privatePackageProblems(manifest) {
  return dependencyEntries(manifest)
    .filter(({ name }) => PRIVATE_SCOPES.some((scope) => name.startsWith(scope)))
    .map(
      ({ field, name }) =>
        `${field} names ${name}, a private package of the Prisma ORM repository; use its published @prisma/orm-* entrypoint`,
    );
}

export function ormVersionProblems(manifest, ormVersions) {
  return dependencyEntries(manifest)
    .filter(({ field, name }) => field !== 'peerDependencies' && isOrmPackage(name))
    .filter(({ name, spec }) => ormVersions[name] !== spec)
    .map(({ field, name, spec }) =>
      ormVersions[name] === undefined
        ? `${field} names ${name}, which the published package does not list as a development dependency`
        : `${field} names ${name}@${spec}, but the published package develops against ${ormVersions[name]}`,
    );
}

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function publishedPackageProblems(manifest, directory) {
  const problems = [];
  if (manifest.license !== LICENSE) {
    problems.push(`"license" is ${JSON.stringify(manifest.license)}, expected "${LICENSE}"`);
  }
  const repository = manifest.repository;
  if (
    typeof repository !== 'object' ||
    repository === null ||
    repository.type !== 'git' ||
    repository.url !== REPOSITORY_URL ||
    repository.directory !== directory
  ) {
    problems.push(
      `"repository" is ${JSON.stringify(repository)}, expected { "type": "git", "url": "${REPOSITORY_URL}", "directory": "${directory}" }`,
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
  for (const [name, spec] of Object.entries(manifest.peerDependencies ?? {})) {
    if (!name.startsWith(ORM_SCOPE)) continue;
    const development = manifest.devDependencies?.[name];
    if (development !== spec) {
      problems.push(
        `peer ${name}@${spec} differs from its development dependency ${development ?? '(missing)'}`,
      );
    }
    if (spec.includes('8.0.0-') && !EXACT_VERSION.test(spec)) {
      problems.push(
        `peer ${name}@${spec} must be one exact version until release 8.0: a range of 8.0 prereleases can be satisfied by another release candidate`,
      );
    }
  }
  return problems;
}

export function parseOverrides(workspaceYaml) {
  const lines = workspaceYaml.split(/\r?\n/);
  const start = lines.findIndex((line) => /^overrides:\s*$/.test(line));
  if (start === -1) return {};
  const overrides = {};
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const entry = /^\s+['"]?([^'":]+(?::[^'":]+)?)['"]?:\s*['"]?([^'"\s#]+)['"]?/.exec(line);
    if (!/^\s/.test(line) || entry === null) break;
    overrides[entry[1]] = entry[2];
  }
  return overrides;
}

export function cliOverrideProblems(overrides, peers, cliDependencies) {
  const problems = [];
  for (const [key, version] of Object.entries(overrides)) {
    const match = CLI_OVERRIDE.exec(key);
    if (match === null) continue;
    const name = match[1];
    if (peers[name] === undefined) {
      problems.push(
        `override ${key} names a package the published package does not take as a peer`,
      );
      continue;
    }
    if (version !== peers[name]) {
      problems.push(`override ${key} is ${version}, but the peer version is ${peers[name]}`);
    }
    if (cliDependencies[name] === peers[name]) {
      problems.push(
        `override ${key} is no longer needed: the installed prisma CLI already depends on ${name}@${peers[name]}; remove it`,
      );
    }
  }
  return problems;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function workspaceManifests(root) {
  const manifests = [{ directory: '.', manifest: readJson(join(root, 'package.json')) }];
  for (const folder of WORKSPACE_FOLDERS) {
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const directory = `${folder}/${entry.name}`;
      manifests.push({ directory, manifest: readJson(join(root, directory, 'package.json')) });
    }
  }
  return manifests;
}

export function checkWorkspace(root) {
  const manifests = workspaceManifests(root);
  const published = manifests.filter(
    ({ directory, manifest }) => directory !== '.' && manifest.private !== true,
  );
  const [extension] = published;
  if (extension === undefined) return ['no published package found under packages/'];
  const ormVersions = Object.fromEntries(
    Object.entries(extension.manifest.devDependencies ?? {}).filter(([name]) => isOrmPackage(name)),
  );
  const publishedDirectories = new Set(published.map(({ directory }) => directory));
  const problems = manifests.flatMap(({ directory, manifest }) =>
    [
      ...privatePackageProblems(manifest),
      ...ormVersionProblems(manifest, ormVersions),
      ...(publishedDirectories.has(directory) ? publishedPackageProblems(manifest, directory) : []),
    ].map((problem) => `${directory}/package.json: ${problem}`),
  );
  const cliManifest = readJson(
    join(root, extension.directory, 'node_modules', 'prisma', 'package.json'),
  );
  const overrides = parseOverrides(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'));
  problems.push(
    ...cliOverrideProblems(
      overrides,
      extension.manifest.peerDependencies ?? {},
      cliManifest.dependencies ?? {},
    ).map((problem) => `pnpm-workspace.yaml: ${problem}`),
  );
  return problems;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkWorkspace(root);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(`\n${problems.length} manifest problem(s)`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
