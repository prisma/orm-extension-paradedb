#!/usr/bin/env node
/**
 * Fails when a release is due: the `prisma` CLI under npm's `latest` tag is built on an ORM release newer than every one the package's version under `latest` accepts. A release built on the CLI's release is then both needed and possible, because the CLI overrides can go. Also fails when it cannot tell which release the CLI is built on.
 *
 *   node scripts/check-published-version.mjs
 *
 * Writes the versions it compared to $GITHUB_OUTPUT as `versions` when that is set.
 */

import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { viewField } from './registry.mjs';
import { compareVersions, parseVersion } from './versions.mjs';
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
    accepted: (spec) => [view(`${FRAMEWORK}@${spec}`, 'version') ?? []].flat(),
  };
}

/** Whether a release is due, and why. `accepted(spec)` lists the ORM versions a dependency spec accepts. */
export function releaseDue({ name, published, ormLatest, cliToolchain, accepted }) {
  const target = parseVersion(cliToolchain ?? '');
  if (target === null) {
    return {
      due: true,
      reason: `cannot tell which release the prisma CLI is built on: prisma@latest names ${TOOLCHAIN}@${cliToolchain}. Read its dependencies and update this check`,
    };
  }
  if (published === undefined) {
    return {
      due: true,
      reason: `${name} has no version under latest. Release one built for ${cliToolchain}`,
    };
  }
  const at = `${name}@${published.version}`;
  if (published.ormSpec === undefined) {
    return {
      due: true,
      reason: `${at} names no ${FRAMEWORK}. Release a version built for ${cliToolchain}`,
    };
  }
  const newestAccepted = accepted(published.ormSpec)
    .map(parseVersion)
    .filter((version) => version !== null)
    .sort(compareVersions)
    .at(-1);
  if (newestAccepted === undefined || compareVersions(target, newestAccepted) > 0) {
    return {
      due: true,
      reason: `${at} requires ${FRAMEWORK}@${published.ormSpec}, and the prisma CLI under latest is built on ${cliToolchain} (the newest ORM release is ${ormLatest}). Move onto ${cliToolchain} with the upgrade flow and release it (CONTRIBUTING.md, "Making a release")`,
    };
  }
  return {
    due: false,
    reason: `${at} requires ${FRAMEWORK}@${published.ormSpec}, and the prisma CLI under latest is built on ${cliToolchain}, so no newer release is possible yet (the newest ORM release is ${ormLatest})`,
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
