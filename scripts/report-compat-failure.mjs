#!/usr/bin/env node
/**
 * Records a failed run against the Prisma ORM's `dev` packages in one open issue labelled `compat-dev`: it comments on the oldest open one, or opens one when there is none. Fixing the break and closing the issue is a maintainer's job.
 *
 * Reads RUN_URL and ORM_VERSIONS from the environment, and uses `gh` with the workflow's token.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LABEL = 'compat-dev';
export const TITLE = 'The newest Prisma ORM packages under the dev tag break this package';

/** Comment on the oldest open issue, or open one. */
export function issueAction(openIssues) {
  if (openIssues.length === 0) return { kind: 'create' };
  const [oldest] = [...openIssues].sort((a, b) => a.number - b.number);
  return { kind: 'comment', number: oldest.number };
}

export function failureReport({ runUrl, ormVersions }) {
  const versions = ormVersions.trim() === '' ? ['(not resolved)'] : ormVersions.trim().split(/\s+/);
  return [
    `The nightly run against the Prisma ORM's \`dev\` packages failed: ${runUrl}`,
    '',
    'It installed:',
    '',
    ...versions.map((version) => `- \`${version}\``),
    '',
    "Either the ORM's `main` broke something this package relies on, which belongs in an issue on [prisma/orm](https://github.com/prisma/orm/issues), or this package must change before it moves to the next ORM release. Close this issue once the run passes again.",
  ].join('\n');
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

function main() {
  const body = failureReport({
    runUrl: process.env.RUN_URL ?? '(unknown run)',
    ormVersions: process.env.ORM_VERSIONS ?? '',
  });
  gh([
    'label',
    'create',
    LABEL,
    '--force',
    '--color',
    'B60205',
    '--description',
    "A run against the Prisma ORM's dev packages failed",
  ]);
  const open = JSON.parse(
    gh(['issue', 'list', '--label', LABEL, '--state', 'open', '--json', 'number']),
  );
  const action = issueAction(open);
  if (action.kind === 'comment') {
    gh(['issue', 'comment', String(action.number), '--body', body]);
    console.log(`Commented on issue #${action.number}`);
  } else {
    console.log(gh(['issue', 'create', '--title', TITLE, '--label', LABEL, '--body', body]));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
