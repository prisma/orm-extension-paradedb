#!/usr/bin/env node
/**
 * The publish workflow's decisions, in one place so that they are tested: whether a run releases, under which npm dist-tag, the release notes from `CHANGELOG.md`, and the GitHub release.
 *
 *   node scripts/release.mjs plan                       writes version, tag, prerelease, release and dry-run to $GITHUB_OUTPUT
 *   node scripts/release.mjs pull-request <commit>      writes version, release and tag for a pull request based on <commit>, refusing what the publish would refuse
 *   node scripts/release.mjs notes <version> <file>     writes the changelog's section for the version to the file
 *   node scripts/release.mjs github-release <version> <notes file> <prerelease>
 *
 * `plan` reads its event from the environment: EVENT_NAME, DRY_RUN (the dispatch input), REF and PUSH_BEFORE (the commit `main` was on before the push).
 *
 * `notes` and `github-release` import nothing that needs an install, so the release job runs them without one.
 */

import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registryVersions } from './registry.mjs';
import { parseVersion } from './versions.mjs';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = ['ea', 'preview', 'rc'];

/** A refusal the workflow shows as one error annotation. */
export class Refusal extends Error {}

/** Whether the version is at the `dev` level, which sorts below every published level and is never published. `main` holds one between releases that need no version of their own, such as before the first release. */
export function isDevelopmentVersion(version) {
  return parseVersion(version)?.prerelease[0] === 'dev';
}

/** The version's maturity level: `ga` for a plain version, else its level word. Anything else, such as a development version, is never published. */
export function levelOf(version) {
  const parsed = parseVersion(version);
  if (parsed === null) throw new Refusal(`${version} is not a version`);
  if (isDevelopmentVersion(version)) {
    throw new Refusal(
      `${version} is a development version, which is never published. Raise the package's version to <version>-<ea|preview|rc>.<n> or a plain version to release it`,
    );
  }
  if (parsed.prerelease.length === 0) return 'ga';
  const [level, counter, ...rest] = parsed.prerelease;
  if (LEVELS.includes(level) && /^\d+$/.test(counter ?? '') && rest.length === 0) return level;
  throw new Refusal(
    `${version} is neither a plain version nor <version>-<ea|preview|rc>.<n>, so it has no level to publish under. Set the package's version to one of those forms`,
  );
}

function gaVersions(registryVersions) {
  return registryVersions
    .map(parseVersion)
    .filter((parsed) => parsed !== null && parsed.major >= 1 && parsed.prerelease.length === 0);
}

/** Whether the package has had a GA release: a plain version with a major of 1 or more. The `0.x` versions on npm were initial development, as the Prisma ORM repository's own publish rule says. */
export function wasEverGa(registryVersions) {
  return gaVersions(registryVersions).length > 0;
}

/**
 * The npm dist-tag, by the Prisma ORM's versioning rules (docs/oss/versioning.md and ADR 330): `latest` for a GA version, and for a version below GA while the package has never had a GA release; otherwise the level's own tag, so that a plain install keeps giving the last GA version. Within a major, a package that has been GA never goes back below GA: users on a caret range would silently stop getting updates.
 */
export function distTagFor(version, registryVersions) {
  const level = levelOf(version);
  if (level === 'ga' || !wasEverGa(registryVersions)) return 'latest';
  const { major } = parseVersion(version);
  const gaInMajor = gaVersions(registryVersions).find((parsed) => parsed.major === major);
  if (gaInMajor !== undefined) {
    throw new Refusal(
      `${version} is below GA, and the package already has a GA version in major ${major}. Within a major a package never goes back below GA; publish a plain version, or this level in the next major`,
    );
  }
  return level;
}

/** Whether the version differs from the earlier one. An unreadable earlier version counts as a change, and the registry check then refuses a version that is already published. */
export function versionChanged(before, after) {
  return before === null || before !== after;
}

/** Whether a change from `before` to `after` releases `after`: it changed, and is not a development version. */
export function releasesVersion(before, after) {
  return versionChanged(before, after) && !isDevelopmentVersion(after);
}

/** What merging a pull request would release, refusing what the publish would refuse, so that a refusal shows in review. */
export function planPullRequest({ version, versionBefore, registry }) {
  const release = releasesVersion(versionBefore, version);
  return { version, release, tag: release ? distTagFor(version, registry) : '' };
}

/** The body of the `## <version>` section of a changelog, without its heading. `null` when there is no such section or it is empty. */
export function changelogSection(changelog, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const heading = new RegExp(`^## \\[?v?${escaped}\\]?(?:\\s|$)`);
  const lines = changelog.split('\n');
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  const body = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
  return body === '' ? null : body;
}

/** The publish workflow's plan for one run. Refuses a real publish outside `main`. */
export function planRelease({ eventName, dryRunInput, ref, version, versionBefore, registry }) {
  const dryRun = eventName === 'workflow_dispatch' && dryRunInput !== 'false';
  if (!dryRun && ref !== 'refs/heads/main') {
    throw new Refusal(
      `A real publish runs only from main, not ${ref}. Dispatch from main, or with dry-run on`,
    );
  }
  const release = eventName === 'workflow_dispatch' || releasesVersion(versionBefore, version);
  if (!release) return { version, tag: '', prerelease: false, release, dryRun };
  return {
    version,
    tag: distTagFor(version, registry),
    prerelease: levelOf(version) !== 'ga',
    release,
    dryRun,
  };
}

/**
 * Creates the GitHub release `v<version>` at `sha`, which also creates the tag, or brings an existing release's title, notes and pre-release flag up to date, so that re-running the release job finishes a release that failed part-way. `gh(args)` runs the GitHub CLI and returns its exit status.
 */
export function githubRelease(gh, { version, sha, notesFile, prerelease }) {
  const tag = `v${version}`;
  const common = ['--title', tag, '--notes-file', notesFile, `--prerelease=${prerelease}`];
  if (gh(['release', 'view', tag]) === 0) {
    return gh(['release', 'edit', tag, ...common]);
  }
  return gh(['release', 'create', tag, '--target', sha, ...common]);
}

function readVersionAt(commit, manifestPath) {
  if (!commit || /^0+$/.test(commit)) return null;
  const result = spawnSync('git', ['show', `${commit}:${manifestPath}`], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  });
  return result.status === 0 ? JSON.parse(result.stdout).version : null;
}

function writeOutputs(outputs) {
  const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}`);
  for (const line of lines) console.log(line);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
}

async function publishedPackage() {
  const workspace = await import('./workspace.mjs');
  return workspace.publishedPackage();
}

async function plan() {
  const { directory, manifest } = await publishedPackage();
  const result = planRelease({
    eventName: process.env.EVENT_NAME,
    dryRunInput: process.env.DRY_RUN,
    ref: process.env.REF,
    version: manifest.version,
    versionBefore: readVersionAt(process.env.PUSH_BEFORE, `${directory}/package.json`),
    registry: registryVersions(manifest.name),
  });
  writeOutputs({
    version: result.version,
    tag: result.tag,
    prerelease: result.prerelease,
    release: result.release,
    'dry-run': result.dryRun,
  });
}

async function pullRequest(commit) {
  const { directory, manifest } = await publishedPackage();
  writeOutputs(
    planPullRequest({
      version: manifest.version,
      versionBefore: readVersionAt(commit, `${directory}/package.json`),
      registry: registryVersions(manifest.name),
    }),
  );
}

function notes(version, file) {
  const body = changelogSection(
    readFileSync(join(repositoryRoot, 'CHANGELOG.md'), 'utf8'),
    version,
  );
  if (body === null) {
    throw new Refusal(
      `CHANGELOG.md has no section "## ${version}" with entries. Move the Unreleased entries under that heading`,
    );
  }
  writeFileSync(file, `${body}\n`);
}

function runGh(args) {
  return spawnSync('gh', args, { stdio: ['ignore', 'inherit', 'inherit'] }).status ?? 1;
}

function release(version, notesFile, prerelease) {
  const status = githubRelease(runGh, {
    version,
    sha: process.env.GITHUB_SHA,
    notesFile,
    prerelease: prerelease === 'true',
  });
  if (status !== 0) throw new Error(`gh exited with ${status}`);
}

const COMMANDS = {
  plan,
  'pull-request': pullRequest,
  notes,
  'github-release': release,
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...args] = process.argv.slice(2);
  const run = COMMANDS[command];
  if (run === undefined) {
    console.error(`Usage: release.mjs <${Object.keys(COMMANDS).join('|')}> …`);
    process.exit(2);
  }
  try {
    await run(...args);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.log(
      process.env.GITHUB_ACTIONS === 'true' ? `::error::${error.message}` : error.message,
    );
    process.exit(1);
  }
}
