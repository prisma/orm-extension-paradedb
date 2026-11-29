#!/usr/bin/env node
/**
 * The publish workflow's decisions, in one place so that they are tested: whether a run releases, under which npm dist-tag, the release notes from `CHANGELOG.md`, and the GitHub release.
 *
 *   node scripts/release.mjs plan                       writes version, tag, prerelease, release and dry-run to $GITHUB_OUTPUT
 *   node scripts/release.mjs notes <version> <file>     writes the changelog's section for the version to the file
 *   node scripts/release.mjs github-release <version> <notes file> <prerelease>
 *
 * `plan` reads its event from the environment: EVENT_NAME, DRY_RUN (the dispatch input), REF and PUSH_BEFORE (the commit `main` was on before the push).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseVersion } from './check-manifests.mjs';
import { publishedPackage, repositoryRoot } from './workspace.mjs';

const LEVELS = ['ea', 'preview', 'rc'];

/** The version's maturity level: `ga` for a plain version, else its level word. Anything else, such as a development build, is never published. */
export function levelOf(version) {
  const parsed = parseVersion(version);
  if (parsed === null) throw new Error(`${version} is not a version`);
  if (parsed.prerelease.length === 0) return 'ga';
  const [level, counter, ...rest] = parsed.prerelease;
  if (LEVELS.includes(level) && /^\d+$/.test(counter ?? '') && rest.length === 0) return level;
  throw new Error(
    `${version} is neither a plain version nor <version>-<ea|preview|rc>.<n>, so it has no level to publish under`,
  );
}

/** Whether the package has had a GA release: a plain version with a major of 1 or more. The `0.x` versions on npm were initial development, as the Prisma ORM repository's own publish rule says. */
export function wasEverGa(registryVersions) {
  return registryVersions.some((version) => {
    const parsed = parseVersion(version);
    return parsed !== null && parsed.major >= 1 && parsed.prerelease.length === 0;
  });
}

/**
 * The npm dist-tag, by the Prisma ORM's versioning rules (docs/oss/versioning.md): `latest` for a GA version, and for a version below GA while the package has never had a GA release; otherwise the level's own tag, so that a plain install keeps giving the last GA version.
 */
export function distTagFor(version, registryVersions) {
  const level = levelOf(version);
  if (level === 'ga' || !wasEverGa(registryVersions)) return 'latest';
  return level;
}

/** Whether a push releases: the package's version differs from the one at the commit before the push. An unreadable earlier version counts as a change, and the registry check then refuses a version that is already published. */
export function versionChanged(before, after) {
  return before === null || before !== after;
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

/** The publish workflow's plan for one run. Throws for a real publish outside `main`. */
export function planRelease({ eventName, dryRunInput, ref, version, versionBefore, registry }) {
  const dryRun = eventName === 'workflow_dispatch' && dryRunInput !== 'false';
  if (!dryRun && ref !== 'refs/heads/main') {
    throw new Error(`A real publish runs only from main, not ${ref}. Dispatch with dry-run on.`);
  }
  const release = eventName === 'workflow_dispatch' || versionChanged(versionBefore, version);
  return {
    version,
    tag: distTagFor(version, registry),
    prerelease: levelOf(version) !== 'ga',
    release,
    dryRun,
  };
}

function registryVersions(name) {
  const result = spawnSync('pnpm', ['view', name, 'versions', '--json'], { encoding: 'utf8' });
  if (result.status !== 0) {
    if (/E404|Not Found/.test(result.stderr ?? '')) return [];
    throw new Error(`pnpm view ${name} versions failed:\n${result.stderr}`);
  }
  const versions = JSON.parse(result.stdout);
  return Array.isArray(versions) ? versions : [versions];
}

function versionAt(commit, manifestPath) {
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

function plan() {
  const { directory, manifest } = publishedPackage();
  const result = planRelease({
    eventName: process.env.EVENT_NAME,
    dryRunInput: process.env.DRY_RUN,
    ref: process.env.REF,
    version: manifest.version,
    versionBefore: versionAt(process.env.PUSH_BEFORE, `${directory}/package.json`),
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

function notes(version, file) {
  const body = changelogSection(
    readFileSync(join(repositoryRoot, 'CHANGELOG.md'), 'utf8'),
    version,
  );
  if (body === null) {
    console.error(
      `CHANGELOG.md has no section "## ${version}" with entries. Move the Unreleased entries under that heading in the pull request that raises the version.`,
    );
    process.exit(1);
  }
  writeFileSync(file, `${body}\n`);
}

function githubRelease(version, notesFile, prerelease) {
  const tag = `v${version}`;
  const sha = process.env.GITHUB_SHA;
  const exists = spawnSync('gh', ['release', 'view', tag], { stdio: 'ignore' }).status === 0;
  if (exists) {
    console.log(`Release ${tag} exists; setting its target and title only.`);
    execFileSync('gh', ['release', 'edit', tag, '--target', sha, '--title', tag], {
      stdio: 'inherit',
    });
    return;
  }
  execFileSync(
    'gh',
    [
      'release',
      'create',
      tag,
      '--target',
      sha,
      '--title',
      tag,
      '--notes-file',
      notesFile,
      ...(prerelease === 'true' ? ['--prerelease'] : []),
    ],
    { stdio: 'inherit' },
  );
}

const COMMANDS = { plan, notes, 'github-release': githubRelease };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...args] = process.argv.slice(2);
  const run = COMMANDS[command];
  if (run === undefined) {
    console.error(`Usage: release.mjs <${Object.keys(COMMANDS).join('|')}> …`);
    process.exit(2);
  }
  run(...args);
}
