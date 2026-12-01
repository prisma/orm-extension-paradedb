#!/usr/bin/env node
/**
 * Fails when a release is due: the package's version under npm's `latest` tag cannot be installed beside the Prisma ORM's newest release (before 8.0, its newest release candidate), and the `prisma` CLI under `latest` is built on that release, so the CLI overrides can go and a release is possible.
 *
 *   node scripts/check-published-version.mjs
 *
 * Writes the versions it compared to $GITHUB_OUTPUT as `versions` when that is set.
 */

import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { viewField } from './registry.mjs';
import { publishedPackage } from './workspace.mjs';

const FRAMEWORK = '@prisma/orm-framework';
const TOOLCHAIN = '@prisma/orm-toolchain';
const CLI = 'prisma';

/** The `@prisma/orm-framework` entry of a published manifest: a peer, or an ordinary dependency in the versions the Prisma ORM repository published. */
export function ormSpecOf(manifest) {
  return manifest.peerDependencies?.[FRAMEWORK] ?? manifest.dependencies?.[FRAMEWORK];
}

/** What the check compares, read with `view(specifier, field)`, which returns the registry's value or `undefined`. */
export function readRegistry(view, name) {
  const version = view(`${name}@latest`, 'version');
  const published =
    version === undefined
      ? undefined
      : {
          version,
          ormSpec: ormSpecOf({
            peerDependencies: view(`${name}@${version}`, 'peerDependencies'),
            dependencies: view(`${name}@${version}`, 'dependencies'),
          }),
        };
  return {
    name,
    published,
    ormLatest: view(`${FRAMEWORK}@latest`, 'version'),
    cliToolchain: view(`${CLI}@latest`, 'dependencies')?.[TOOLCHAIN],
    accepts: (spec, candidate) =>
      [view(`${FRAMEWORK}@${spec}`, 'version')].flat().includes(candidate),
  };
}

/** Whether a release is due, and why. */
export function releaseDue({ name, published, ormLatest, cliToolchain, accepts }) {
  if (published === undefined) {
    return {
      due: true,
      reason: `${name} has no version under latest. Release one built for ${FRAMEWORK}@${ormLatest}`,
    };
  }
  const at = `${name}@${published.version}`;
  if (published.ormSpec === undefined) {
    return {
      due: true,
      reason: `${at} names no ${FRAMEWORK}. Release a version built for ${FRAMEWORK}@${ormLatest}`,
    };
  }
  if (accepts(published.ormSpec, ormLatest)) {
    return { due: false, reason: `${at} accepts ${FRAMEWORK}@${ormLatest}` };
  }
  if (cliToolchain !== ormLatest) {
    return {
      due: false,
      reason: `${at} does not accept ${FRAMEWORK}@${ormLatest}, but the prisma CLI under latest is built on ${cliToolchain}, so no release is possible yet`,
    };
  }
  return {
    due: true,
    reason: `${at} requires ${FRAMEWORK}@${published.ormSpec}, so an application on ${FRAMEWORK}@${ormLatest} cannot install it, and the prisma CLI under latest is built on ${ormLatest}. Move onto ${ormLatest} with the upgrade flow and release it (CONTRIBUTING.md, "Making a release")`,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const read = readRegistry(viewField, publishedPackage().manifest.name);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `versions=${read.name}@${read.published?.version ?? '(none)'} ${FRAMEWORK}@${read.ormLatest} ${CLI}>${TOOLCHAIN}@${read.cliToolchain}\n`,
    );
  }
  const { due, reason } = releaseDue(read);
  if (due) {
    console.error(`::error::${reason}`);
    process.exit(1);
  }
  console.log(reason);
}
