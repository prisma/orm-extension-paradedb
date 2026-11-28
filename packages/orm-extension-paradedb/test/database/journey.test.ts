/**
 * An application beside this package, run through the published `prisma` CLI against a real ParadeDB server: its contract space installs `pg_search` in a new database, `db sign` adopts a database that already has it, and `db migrate` moves a database from the package's older heads to the current one.
 *
 * Fails when `PARADEDB_URL` is not set or the server cannot be reached; the message says how to start the server this repository pins.
 */
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PARADEDB_BASELINE_MIGRATION_NAME,
  PARADEDB_SEARCH_PATH_MIGRATION_NAME,
  PARADEDB_SPACE_ID,
  PARADEDB_UPGRADE_MIGRATION_NAME,
} from '../../src/core/constants';
import paradedb from '../../src/exports/control';
import { withClient, withDatabase } from '../support/paradedb-server';
import { packageDirectory, runPrisma, withScratchDirectory } from '../support/prisma-cli';

const JOURNEY_TIMEOUT = 120_000;

const space = paradedb.contractSpace!;
const headHash = space.headRef.hash;

function migration(dirName: string) {
  const found = space.migrations.find((m) => m.dirName === dirName);
  if (found === undefined) throw new Error(`the package has no migration ${dirName}`);
  return found;
}

const oldHead = migration(PARADEDB_BASELINE_MIGRATION_NAME).metadata;
const oldHeadInvariant = oldHead.providedInvariants[0]!;
const publicHead = migration(PARADEDB_UPGRADE_MIGRATION_NAME).metadata.to;

interface Project {
  readonly directory: string;
  readonly url: string;
}

async function prisma(project: Project, args: readonly string[]): Promise<void> {
  const result = await runPrisma(project.directory, args, { DATABASE_URL: project.url });
  expect(result.exitCode, `prisma ${args.join(' ')}:\n${result.stdout}\n${result.stderr}`).toBe(0);
}

function withProject(fn: (project: Project) => Promise<void>): Promise<void> {
  return withDatabase((url) =>
    withScratchDirectory(async (directory) => {
      for (const file of ['prisma.config.ts', 'contract.prisma']) {
        copyFileSync(
          join(packageDirectory, 'test', 'fixtures', 'journey', file),
          join(directory, file),
        );
      }
      const project = { directory, url };
      await prisma(project, ['contract', 'emit']);
      await fn(project);
    }),
  );
}

function query(project: Project, sql: string, values: readonly unknown[] = []) {
  return withClient(project.url, (client) => client.query(sql, [...values]));
}

async function installedExtensions(project: Project): Promise<readonly string[]> {
  const result = await query(project, 'SELECT extname FROM pg_catalog.pg_extension');
  return result.rows.map((row) => row.extname);
}

async function appliedMigrations(project: Project): Promise<readonly string[]> {
  const result = await query(
    project,
    'SELECT migration_name FROM prisma_contract.ledger WHERE space = $1 ORDER BY id',
    [PARADEDB_SPACE_ID],
  );
  return result.rows.map((row) => row.migration_name);
}

async function marker(project: Project) {
  const result = await query(
    project,
    'SELECT core_hash, invariants FROM prisma_contract.marker WHERE space = $1',
    [PARADEDB_SPACE_ID],
  );
  return result.rows.map((row) => ({ hash: row.core_hash, invariants: row.invariants }));
}

async function createApplicationTable(project: Project): Promise<void> {
  await query(
    project,
    'CREATE TABLE "user" (id integer NOT NULL, email text NOT NULL, PRIMARY KEY (id))',
  );
}

async function signOnOldHead(project: Project): Promise<void> {
  await prisma(project, ['migration', 'plan', '--name', 'init']);
  await query(project, 'CREATE EXTENSION pg_search');
  await createApplicationTable(project);
  await prisma(project, ['db', 'sign']);
  await query(
    project,
    'UPDATE prisma_contract.marker SET core_hash = $1, invariants = $2::text[] WHERE space = $3',
    [oldHead.to, [oldHeadInvariant], PARADEDB_SPACE_ID],
  );
}

describe('an application beside the ParadeDB extension, on a ParadeDB server', () => {
  it(
    'installs pg_search in a new database with db init, which then verifies strictly',
    async () => {
      await withProject(async (project) => {
        await prisma(project, ['db', 'init']);

        expect(await installedExtensions(project)).toContain('pg_search');
        expect(await marker(project)).toEqual([{ hash: headHash, invariants: [] }]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'signs a database that has pg_search and no marker, which then verifies strictly',
    async () => {
      await withProject(async (project) => {
        await query(project, 'CREATE EXTENSION pg_search');
        await createApplicationTable(project);

        await prisma(project, ['db', 'sign']);

        expect(await marker(project)).toEqual([{ hash: headHash, invariants: [] }]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'moves a database on the old head that has pg_search to the head with db migrate',
    async () => {
      await withProject(async (project) => {
        await signOnOldHead(project);

        await prisma(project, ['db', 'migrate']);

        expect(await marker(project)).toEqual([{ hash: headHash, invariants: [oldHeadInvariant] }]);
        expect(await appliedMigrations(project)).toEqual([
          PARADEDB_UPGRADE_MIGRATION_NAME,
          PARADEDB_SEARCH_PATH_MIGRATION_NAME,
        ]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'creates pg_search when db migrate moves a database on the old head that lacks it',
    async () => {
      await withProject(async (project) => {
        await signOnOldHead(project);
        await query(project, 'DROP EXTENSION pg_search');

        await prisma(project, ['db', 'migrate']);

        expect(await installedExtensions(project)).toContain('pg_search');
        expect(await marker(project)).toEqual([{ hash: headHash, invariants: [oldHeadInvariant] }]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'moves a database whose marker declares pg_search in public to the head with a migration that has no operations',
    async () => {
      await withProject(async (project) => {
        await signOnOldHead(project);
        await query(project, 'UPDATE prisma_contract.marker SET core_hash = $1 WHERE space = $2', [
          publicHead,
          PARADEDB_SPACE_ID,
        ]);

        await prisma(project, ['db', 'migrate']);

        expect(migration(PARADEDB_SEARCH_PATH_MIGRATION_NAME).ops).toEqual([]);
        expect(await appliedMigrations(project)).toEqual([PARADEDB_SEARCH_PATH_MIGRATION_NAME]);
        expect((await marker(project))[0]?.hash).toBe(headHash);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );
});
