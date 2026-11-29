#!/usr/bin/env node
/**
 * Checks around the real publish that a dry run cannot make, for the publish job, which installs nothing:
 *
 *   node scripts/publish-checks.mjs npm-version                 refuses an npm older than trusted publishing needs
 *   node scripts/publish-checks.mjs provenance <name> <version> waits for the published version and refuses it without a provenance attestation
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { viewField } from './registry.mjs';
import { compareVersions, parseVersion } from './versions.mjs';

export const TRUSTED_PUBLISHING_NPM = '11.5.1';
const SLSA_PROVENANCE = /^https:\/\/slsa\.dev\/provenance\//;

/** Whether this npm can publish with trusted publishing, which npm added in 11.5.1. */
export function supportsTrustedPublishing(npmVersion) {
  const parsed = parseVersion(npmVersion.trim());
  return parsed !== null && compareVersions(parsed, parseVersion(TRUSTED_PUBLISHING_NPM)) >= 0;
}

/** Whether a version's `dist.attestations` include an SLSA provenance statement. */
export function hasProvenance(attestations) {
  return SLSA_PROVENANCE.test(attestations?.provenance?.predicateType ?? '');
}

/** Polls the registry, which shows a new version only after a while, until the version's attestations appear or the attempts run out. */
export async function waitForAttestations({ view, sleep, attempts = 12, intervalMs = 10_000 }) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const attestations = view();
    if (attestations !== undefined) return attestations;
    if (attempt < attempts) await sleep(intervalMs);
  }
  return undefined;
}

function refuse(message) {
  console.log(process.env.GITHUB_ACTIONS === 'true' ? `::error::${message}` : message);
  process.exit(1);
}

function npmVersion() {
  const version = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
  console.log(`npm ${version}`);
  if (!supportsTrustedPublishing(version)) {
    refuse(
      `npm ${version} cannot publish with trusted publishing, which needs ${TRUSTED_PUBLISHING_NPM} or later. Raise Node.js in .tool-versions to a release that ships it`,
    );
  }
}

async function provenance(name, version) {
  const attestations = await waitForAttestations({
    view: () => viewField(`${name}@${version}`, 'dist.attestations'),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  if (!hasProvenance(attestations)) {
    refuse(
      `${name}@${version} is published without a provenance attestation (${JSON.stringify(attestations ?? null)}). Check that the publish step sets NPM_CONFIG_PROVENANCE and the job has id-token: write`,
    );
  }
  console.log(`${name}@${version} has provenance: ${attestations.url}`);
}

const COMMANDS = { 'npm-version': npmVersion, provenance };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...args] = process.argv.slice(2);
  const run = COMMANDS[command];
  if (run === undefined) {
    console.error(`Usage: publish-checks.mjs <${Object.keys(COMMANDS).join('|')}> …`);
    process.exit(2);
  }
  await run(...args);
}
