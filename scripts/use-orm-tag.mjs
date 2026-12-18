#!/usr/bin/env node
/**
 * Rewrites the workspace to build against the Prisma ORM packages under an npm dist-tag. Run `pnpm install --no-frozen-lockfile` after it. Only the nightly compatibility workflow runs it, on a throwaway checkout; its changes are never committed.
 *
 *   node scripts/use-orm-tag.mjs dev
 *     The newest builds of the ORM's `main`. The `prisma>@prisma/orm-*` overrides point the `prisma` CLI's own copy of the toolchain at them too.
 *   node scripts/use-orm-tag.mjs latest --as-application
 *     What an application installing the package gets: the ORM's newest release (before 8.0, its newest release candidate), the `prisma` CLI under `latest` with the `@prisma/cli-engine` it depends on, and no overrides.
 *
 * Either way, every `@prisma/orm-*` entry of every workspace manifest is rewritten, and each rewritten package (and the CLI, as an application) is added to `minimumReleaseAgeExclude`, because the newest build is often less than a day old.
 */

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import { viewField } from './registry.mjs';
import { publishedPackage, repositoryRoot, workspaceManifests } from './workspace.mjs';

const ORM_SCOPE = '@prisma/orm-';
const FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const CLI = 'prisma';
const CLI_ENGINE = '@prisma/cli-engine';
const NESTED_ORM_OVERRIDE = /^(?!prisma>)[^>]+>(@prisma\/orm-[^@>]+)$/;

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

/** The `prisma>` overrides for each ORM package the CLI depends on, at the version the workspace now installs, beside the overrides that concern other packages. An override of an ORM package of one of the CLI's own dependencies, such as `@prisma/composer-prisma-cloud>@prisma/orm-toolchain`, moves to the same version. */
export function cliOverrides(overrides, cliDependencyNames, versions) {
  const kept = withoutCliOverrides(overrides);
  for (const [key, version] of Object.entries(overrides)) {
    const name = NESTED_ORM_OVERRIDE.exec(key)?.[1];
    if (name !== undefined) kept[key] = versions[name] ?? version;
  }
  for (const name of cliDependencyNames.filter((name) => name.startsWith(ORM_SCOPE)).sort()) {
    if (versions[name] === undefined) {
      throw new Error(`The prisma CLI depends on ${name}, which no workspace manifest names`);
    }
    kept[`prisma>${name}`] = versions[name];
  }
  return kept;
}

/** The overrides without any of an ORM package, as an application has. */
export function withoutCliOverrides(overrides) {
  return Object.fromEntries(
    Object.entries(overrides).filter(([key]) => !key.includes(`>${ORM_SCOPE}`)),
  );
}

/** `minimumReleaseAgeExclude` with each name added once. */
export function releaseAgeExclusions(existing, names) {
  return [...new Set([...existing, ...names])].sort();
}

/** Every change to make, from what the registry answered. */
export function workspaceRewrite({ workspace, versions, cli, asApplication }) {
  const names = Object.keys(versions);
  if (!asApplication) {
    return {
      catalog: workspace.catalog ?? {},
      overrides: cliOverrides(workspace.overrides ?? {}, Object.keys(cli.dependencies), versions),
      minimumReleaseAgeExclude: releaseAgeExclusions(
        workspace.minimumReleaseAgeExclude ?? [],
        names,
      ),
    };
  }
  const catalog = { ...(workspace.catalog ?? {}), [CLI]: cli.version };
  if (cli.dependencies[CLI_ENGINE] !== undefined)
    catalog[CLI_ENGINE] = cli.dependencies[CLI_ENGINE];
  return {
    catalog,
    overrides: withoutCliOverrides(workspace.overrides ?? {}),
    minimumReleaseAgeExclude: releaseAgeExclusions(workspace.minimumReleaseAgeExclude ?? [], [
      ...names,
      CLI,
      CLI_ENGINE,
    ]),
  };
}

function resolveTag(name, tag) {
  const version = viewField(name, `dist-tags.${tag}`);
  if (typeof version !== 'string') throw new Error(`${name} has no version under ${tag}`);
  return version;
}

function main() {
  const [tag, ...flags] = process.argv.slice(2);
  if (tag === undefined) {
    console.error('Usage: use-orm-tag.mjs <dist-tag> [--as-application]');
    process.exit(2);
  }
  const asApplication = flags.includes('--as-application');
  const root = repositoryRoot;
  const self = publishedPackage(root).manifest.name;
  const members = workspaceManifests(root);
  const names = ormPackageNames(
    members.map(({ manifest }) => manifest),
    self,
  );
  const versions = Object.fromEntries(names.map((name) => [name, resolveTag(name, tag)]));
  if (new Set(Object.values(versions)).size > 1) {
    console.log(
      `::warning::The ORM packages under ${tag} are not all one version; a publish may have failed part-way.`,
    );
  }
  for (const { directory, manifest } of members) {
    const path = join(root, directory, 'package.json');
    writeFileSync(path, `${JSON.stringify(rewriteManifest(manifest, versions), null, 2)}\n`);
  }

  const workspacePath = join(root, 'pnpm-workspace.yaml');
  const document = parseDocument(readFileSync(workspacePath, 'utf8'));
  const workspace = document.toJS();
  const cliSpecifier = asApplication ? `${CLI}@latest` : `${CLI}@${workspace.catalog?.[CLI]}`;
  const cli = {
    version: viewField(cliSpecifier, 'version'),
    dependencies: viewField(cliSpecifier, 'dependencies') ?? {},
  };
  const rewrite = workspaceRewrite({ workspace, versions, cli, asApplication });
  for (const [key, value] of Object.entries(rewrite)) document.set(key, value);
  writeFileSync(workspacePath, document.toString());

  const installed = [
    ...Object.entries(versions).map(([name, version]) => `${name}@${version}`),
    `${CLI}@${rewrite.catalog[CLI]}`,
  ];
  console.log(installed.join('\n'));
  console.log(`overrides: ${JSON.stringify(rewrite.overrides)}`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `versions=${installed.join(' ')}\n`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
