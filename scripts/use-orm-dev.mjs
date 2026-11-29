#!/usr/bin/env node
/**
 * Rewrites the workspace to build against the newest Prisma ORM packages under the `dev` dist-tag, which the ORM publishes on every push to its `main`: every `@prisma/orm-*` entry in every workspace manifest, and the `prisma>@prisma/orm-*` overrides for each ORM package the `prisma` CLI depends on, so that the CLI runs the same toolchain. Run `pnpm install --no-frozen-lockfile` after it.
 *
 * Only the nightly compatibility workflow runs it, on a throwaway checkout. Its changes are never committed.
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import {
  publishedPackage,
  readWorkspaceYaml,
  repositoryRoot,
  workspaceManifests,
} from './workspace.mjs';

const ORM_SCOPE = '@prisma/orm-';
const FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

/** Every `@prisma/orm-*` package the manifests name, apart from this repository's own. */
export function ormPackageNames(manifests, self) {
  const names = manifests.flatMap((manifest) =>
    FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {})),
  );
  return [...new Set(names.filter((name) => name.startsWith(ORM_SCOPE) && name !== self))].sort();
}

/** The manifest with each `@prisma/orm-*` entry set to its version in `versions`. */
export function rewriteManifest(manifest, versions) {
  const rewritten = { ...manifest };
  for (const field of FIELDS) {
    if (manifest[field] === undefined) continue;
    rewritten[field] = Object.fromEntries(
      Object.entries(manifest[field]).map(([name, spec]) => [name, versions[name] ?? spec]),
    );
  }
  return rewritten;
}

/** The `prisma>` overrides for each ORM package the CLI depends on, at the version the workspace now installs, beside the overrides that concern other packages. */
export function cliOverrides(overrides, cliDependencyNames, versions) {
  const kept = Object.fromEntries(
    Object.entries(overrides).filter(([key]) => !key.startsWith(`prisma>${ORM_SCOPE}`)),
  );
  for (const name of cliDependencyNames.filter((name) => name.startsWith(ORM_SCOPE)).sort()) {
    if (versions[name] === undefined) {
      throw new Error(`The prisma CLI depends on ${name}, which no workspace manifest names`);
    }
    kept[`prisma>${name}`] = versions[name];
  }
  return kept;
}

function viewJson(specifier, field) {
  return JSON.parse(
    execFileSync('pnpm', ['view', specifier, field, '--json'], { encoding: 'utf8' }),
  );
}

function main() {
  const root = repositoryRoot;
  const self = publishedPackage(root).manifest.name;
  const members = workspaceManifests(root);
  const names = ormPackageNames(
    members.map(({ manifest }) => manifest),
    self,
  );
  const versions = Object.fromEntries(names.map((name) => [name, viewJson(name, 'dist-tags.dev')]));
  for (const [name, version] of Object.entries(versions)) console.log(`${name}@${version}`);
  if (new Set(Object.values(versions)).size > 1) {
    console.log(
      '::warning::The ORM packages under dev are not all one version; a publish may have failed part-way.',
    );
  }

  for (const { directory, manifest } of members) {
    const path = join(root, directory, 'package.json');
    writeFileSync(path, `${JSON.stringify(rewriteManifest(manifest, versions), null, 2)}\n`);
  }

  const cliVersion = readWorkspaceYaml(root).catalog?.prisma;
  if (cliVersion === undefined)
    throw new Error('pnpm-workspace.yaml has no catalog entry for prisma');
  const cliDependencies = Object.keys(viewJson(`prisma@${cliVersion}`, 'dependencies'));
  const workspacePath = join(root, 'pnpm-workspace.yaml');
  const document = parseDocument(readFileSync(workspacePath, 'utf8'));
  const overrides = cliOverrides(document.toJS().overrides ?? {}, cliDependencies, versions);
  document.set('overrides', overrides);
  writeFileSync(workspacePath, document.toString());
  console.log(`overrides: ${JSON.stringify(overrides)}`);
  if (process.env.GITHUB_OUTPUT) {
    const list = Object.entries(versions).map(([name, version]) => `${name}@${version}`);
    appendFileSync(process.env.GITHUB_OUTPUT, `versions=${list.join(' ')}\n`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
