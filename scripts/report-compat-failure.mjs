#!/usr/bin/env node
/**
 * Records a failed nightly compatibility run in one open issue per kind of run: it comments on the oldest open issue with the run's label, or opens one when there is none. Fixing the break and closing the issue is a maintainer's job.
 *
 *   node scripts/report-compat-failure.mjs <dev|application|published>
 *
 * Reads RUN_URL and ORM_VERSIONS from the environment, and uses `gh` with the workflow's token.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RUNS = {
  dev: {
    label: 'compat-dev',
    color: 'B60205',
    description: "A run against the Prisma ORM's dev packages failed",
    title: 'The newest Prisma ORM packages under the dev tag break this package',
    summary: "The nightly run against the Prisma ORM's `dev` packages failed",
    advice:
      "Either the ORM's `main` broke something this package relies on, which belongs in an issue on [prisma/orm](https://github.com/prisma/orm/issues), or this package must change before it moves to the next ORM release.",
  },
  application: {
    label: 'compat-application',
    color: 'D93F0B',
    description: 'A run of the package as an application installs it failed',
    title: 'The package fails as an application installs it, with the newest Prisma release',
    summary:
      'The nightly run that installs the package as an application does (the newest Prisma ORM release, the newest `prisma` CLI, no overrides) failed',
    advice:
      'Before release 8.0 this fails until a release candidate contains what the source needs: then move onto it with the upgrade flow and release a version built for it. From release 8.0, a Prisma release or a `prisma` CLI release broke applications that use this package. Find out which, and report a break of a GA promise on [prisma/orm](https://github.com/prisma/orm/issues).',
  },
  published: {
    label: 'compat-published',
    color: 'FBCA04',
    description: 'A release of the package is due, or the check could not tell',
    title:
      'A release is due: the prisma CLI is built on a Prisma ORM release the published version does not accept',
    summary: "The nightly check of the package's version under npm's `latest` tag failed",
    versionsHeading: 'It compared:',
    advice:
      'The run log says which: either the `prisma` CLI is built on a Prisma ORM release that the published version does not accept, so move onto that release with the upgrade flow and release it (CONTRIBUTING.md, "Making a release"); or it could not tell which release the `prisma` CLI is built on, because the CLI no longer names one exact `@prisma/orm-toolchain` version, so update `scripts/check-published-version.mjs`; or the npm registry could not be read, and the next run will tell.',
  },
};

/** Comment on the oldest open issue, or open one. */
export function issueAction(openIssues) {
  if (openIssues.length === 0) return { kind: 'create' };
  const [oldest] = [...openIssues].sort((a, b) => a.number - b.number);
  return { kind: 'comment', number: oldest.number };
}

export function failureReport(run, { runUrl, ormVersions }) {
  const versions = ormVersions.trim() === '' ? ['(not resolved)'] : ormVersions.trim().split(/\s+/);
  return [
    `${run.summary}: ${runUrl}`,
    '',
    run.versionsHeading ?? 'It installed:',
    '',
    ...versions.map((version) => `- \`${version}\``),
    '',
    run.advice,
    '',
    'Close this issue once the run passes again.',
  ].join('\n');
}

/** Ensures the label, then comments or opens the issue. `gh(args)` runs the GitHub CLI and returns its standard output. */
export function reportFailure(gh, run, { runUrl, ormVersions }) {
  const body = failureReport(run, { runUrl, ormVersions });
  gh([
    'label',
    'create',
    run.label,
    '--force',
    '--color',
    run.color,
    '--description',
    run.description,
  ]);
  const open = JSON.parse(
    gh(['issue', 'list', '--label', run.label, '--state', 'open', '--json', 'number']),
  );
  const action = issueAction(open);
  if (action.kind === 'comment') {
    gh(['issue', 'comment', String(action.number), '--body', body]);
    return `Commented on issue #${action.number}`;
  }
  return gh(['issue', 'create', '--title', run.title, '--label', run.label, '--body', body]);
}

function runGh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const run = RUNS[process.argv[2]];
  if (run === undefined) {
    console.error(`Usage: report-compat-failure.mjs <${Object.keys(RUNS).join('|')}>`);
    process.exit(2);
  }
  console.log(
    reportFailure(runGh, run, {
      runUrl: process.env.RUN_URL ?? '(unknown run)',
      ormVersions: process.env.ORM_VERSIONS ?? '',
    }),
  );
}
