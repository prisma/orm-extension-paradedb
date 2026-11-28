/**
 * What the checks need to know about this repository, read from its files rather than written into each script: the workspace members `pnpm-workspace.yaml` lists, the published package among them, and the repository URL in the root `package.json`.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function readWorkspaceYaml(root = repositoryRoot) {
  return parse(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')) ?? {};
}

function expandMember(root, pattern) {
  if (!pattern.endsWith('/*'))
    return existsSync(join(root, pattern, 'package.json')) ? [pattern] : [];
  const folder = pattern.slice(0, -2);
  if (!existsSync(join(root, folder))) return [];
  return readdirSync(join(root, folder), { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && existsSync(join(root, folder, entry.name, 'package.json')),
    )
    .map((entry) => `${folder}/${entry.name}`);
}

/** Every workspace member, the root first, each with its directory (relative, `.` for the root) and its manifest. */
export function workspaceManifests(root = repositoryRoot) {
  const members = (readWorkspaceYaml(root).packages ?? []).flatMap((pattern) =>
    expandMember(root, pattern),
  );
  return [
    { directory: '.', manifest: readJson(join(root, 'package.json')) },
    ...members.sort().map((directory) => ({
      directory,
      manifest: readJson(join(root, directory, 'package.json')),
    })),
  ];
}

/** The workspace members published to npm: those not marked `"private": true`. */
export function publishedPackages(root = repositoryRoot) {
  return workspaceManifests(root).filter(
    ({ directory, manifest }) => directory !== '.' && manifest.private !== true,
  );
}

/** The one published package. The checks are written for a repository that publishes one. */
export function publishedPackage(root = repositoryRoot) {
  const published = publishedPackages(root);
  if (published.length !== 1) {
    throw new Error(
      `Expected one published workspace package, found ${published.length}: ${published.map(({ directory }) => directory).join(', ')}`,
    );
  }
  return published[0];
}

/** The URL the root `package.json` gives under `repository.url`, such as `https://github.com/prisma/orm-extension-paradedb.git`. */
export function repositoryUrl(root = repositoryRoot) {
  const url = readJson(join(root, 'package.json')).repository?.url;
  if (typeof url !== 'string') {
    throw new Error('The root package.json has no "repository": { "url": … }');
  }
  return url;
}

/** `owner/name` of the GitHub repository, from {@link repositoryUrl}. */
export function githubRepository(root = repositoryRoot) {
  const match = /github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?$/.exec(repositoryUrl(root));
  if (match === null) throw new Error(`Not a GitHub repository URL: ${repositoryUrl(root)}`);
  return match[1];
}
