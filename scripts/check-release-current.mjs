#!/usr/bin/env node
/**
 * Fails when the package's version under npm's `latest` tag cannot be installed beside the Prisma ORM's newest release (before 8.0, its newest release candidate), so that a new ORM release is a prompt to release a version built for it.
 *
 *   node scripts/check-release-current.mjs
 *
 * Writes the versions it compared to $GITHUB_OUTPUT as `versions` when that is set.
 */

import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { viewField } from './registry.mjs';
import { publishedPackage } from './workspace.mjs';

const FRAMEWORK = '@prisma/orm-framework';

/** The `@prisma/orm-framework` entry of a published manifest: a peer, or an ordinary dependency in the versions the Prisma ORM repository published. */
export function ormSpecOf(manifest) {
  return manifest.peerDependencies?.[FRAMEWORK] ?? manifest.dependencies?.[FRAMEWORK];
}

/** Why the published version is behind the newest ORM release, or `undefined` when it accepts it. `accepts(spec, version)` says whether a dependency spec accepts a version. */
export function releaseBehind({ name, published, ormLatest, accepts }) {
  if (published === undefined) {
    return `${name} has no version under latest. Release one built for ${FRAMEWORK}@${ormLatest}`;
  }
  const at = `${name}@${published.version}`;
  if (published.ormSpec === undefined) {
    return `${at} names no ${FRAMEWORK}. Release a version built for ${FRAMEWORK}@${ormLatest}`;
  }
  if (accepts(published.ormSpec, ormLatest)) return undefined;
  return `${at} requires ${FRAMEWORK}@${published.ormSpec}, so an application on ${FRAMEWORK}@${ormLatest} cannot install it. Move onto ${ormLatest} with the upgrade flow and release a version built for it (CONTRIBUTING.md, "Making a release")`;
}

function registryAccepts(spec, version) {
  const matched = viewField(`${FRAMEWORK}@${spec}`, 'version');
  return [matched].flat().includes(version);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { name } = publishedPackage().manifest;
  const ormLatest = viewField(`${FRAMEWORK}@latest`, 'version');
  const version = viewField(`${name}@latest`, 'version');
  const published =
    version === undefined
      ? undefined
      : {
          version,
          ormSpec: ormSpecOf({
            peerDependencies: viewField(`${name}@${version}`, 'peerDependencies'),
            dependencies: viewField(`${name}@${version}`, 'dependencies'),
          }),
        };
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `versions=${name}@${version ?? '(none)'} ${FRAMEWORK}@${ormLatest}\n`,
    );
  }
  const problem = releaseBehind({ name, published, ormLatest, accepts: registryAccepts });
  if (problem !== undefined) {
    console.error(`::error::${problem}`);
    process.exit(1);
  }
  console.log(`${name}@${version} accepts ${FRAMEWORK}@${ormLatest}`);
}
