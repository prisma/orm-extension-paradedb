#!/usr/bin/env node
/**
 * Re-emits `ops.json` and `migration.json` of the published package's head migrations, the ones that end at the hash `migrations/refs/head.json` names, by running each one's `migration.ts`, then formats them as Biome would.
 *
 * Older migrations are published and never change, so they are left as they are. A change to `src/contract.prisma` needs a new migration, not this script.
 */

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishedPackage, repositoryRoot } from './workspace.mjs';

const root = repositoryRoot;
const packageDirectory = join(root, publishedPackage(root).directory);
const migrationsDirectory = join(packageDirectory, 'migrations');

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function headMigrations(migrations, headHash) {
  return migrations.filter(({ to }) => to === headHash).map(({ name }) => name);
}

function formatWithBiome(path) {
  const formatted = execFileSync(
    join(root, 'node_modules', '.bin', 'biome'),
    ['format', '--stdin-file-path', basename(path)],
    {
      cwd: root,
      input: readFileSync(path, 'utf8'),
      encoding: 'utf8',
    },
  );
  writeFileSync(path, formatted);
}

function main() {
  const headHash = readJson(join(migrationsDirectory, 'refs', 'head.json')).hash;
  const migrations = readdirSync(migrationsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{8}T\d{4}_/.test(entry.name))
    .map(({ name }) => ({
      name,
      to: readJson(join(migrationsDirectory, name, 'migration.json')).to,
    }));
  const heads = headMigrations(migrations, headHash);
  if (heads.length === 0) {
    console.error(`No migration ends at the head hash ${headHash} in migrations/refs/head.json.`);
    process.exit(1);
  }
  for (const name of heads) {
    execFileSync(
      join(packageDirectory, 'node_modules', '.bin', 'tsx'),
      [join('migrations', name, 'migration.ts')],
      {
        cwd: packageDirectory,
        stdio: ['ignore', 'ignore', 'inherit'],
      },
    );
    for (const file of ['ops.json', 'migration.json']) {
      formatWithBiome(join(migrationsDirectory, name, file));
    }
    console.error(`Re-emitted ${name}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
