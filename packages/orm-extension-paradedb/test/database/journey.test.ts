/**
 * An application beside this package, run through the published `prisma` CLI against the ParadeDB image this repository pins: `db init` on a new database, `db sign` adopting a database that has `pg_search`, and `db migrate` from the package's older heads to the current one.
 *
 * Facts about the image these tests follow: its bootstrap script installs `vector` and `pg_search` in `template1`, so a new database has both; `pg_search.control` names `schema = paradedb` and `requires = 'vector'`, so `pg_search` is always in schema `paradedb` and needs `vector`. The databases put `paradedb` on the search path unless a test says otherwise (see `../support/paradedb-server.ts`).
 *
 * Fails when `PARADEDB_URL` is not set or the server cannot be reached; the message says how to start the server this repository pins.
 */
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PARADEDB_BASELINE_MIGRATION_NAME,
  PARADEDB_FIRST_HEAD_INSTALL_MIGRATION_NAME,
  PARADEDB_SEARCH_PATH_INSTALL_MIGRATION_NAME,
  PARADEDB_SEARCH_PATH_MIGRATION_NAME,
  PARADEDB_SPACE_ID,
  PARADEDB_UPGRADE_MIGRATION_NAME,
} from '../../src/core/constants';
import paradedb from '../../src/exports/control';
import { type DatabaseOptions, withClient, withDatabase } from '../support/paradedb-server';
import {
  type CliResult,
  packageDirectory,
  runPrisma,
  withScratchDirectory,
} from '../support/prisma-cli';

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

function prismaResult(project: Project, args: readonly string[]): Promise<CliResult> {
  return runPrisma(project.directory, args, { DATABASE_URL: project.url });
}

async function prisma(project: Project, args: readonly string[]): Promise<void> {
  const result = await prismaResult(project, args);
  expect(result.exitCode, `prisma ${args.join(' ')}:\n${result.stdout}\n${result.stderr}`).toBe(0);
}

function withProject(
  fn: (project: Project) => Promise<void>,
  options: DatabaseOptions = {},
): Promise<void> {
  return withDatabase(
    (url) =>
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
    options,
  );
}

function query(project: Project, sql: string, values: readonly unknown[] = []) {
  return withClient(project.url, (client) => client.query(sql, [...values]));
}

async function extensionSchemas(project: Project): Promise<Record<string, string>> {
  const result = await query(
    project,
    'SELECT e.extname, n.nspname FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace',
  );
  return Object.fromEntries(result.rows.map((row) => [row.extname, row.nspname]));
}

async function appliedMigrations(project: Project): Promise<readonly string[]> {
  const result = await query(
    project,
    'SELECT migration_name FROM prisma.ledger WHERE space = $1 ORDER BY id',
    [PARADEDB_SPACE_ID],
  );
  return result.rows.map((row) => row.migration_name);
}

async function signature(project: Project) {
  const result = await query(
    project,
    'SELECT core_hash, invariants FROM prisma.signatures WHERE space = $1',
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
  await createApplicationTable(project);
  await prisma(project, ['db', 'sign']);
  await query(
    project,
    'UPDATE prisma.signatures SET core_hash = $1, invariants = $2::text[] WHERE space = $3',
    [oldHead.to, [oldHeadInvariant], PARADEDB_SPACE_ID],
  );
}

describe('an application beside the ParadeDB extension, on the ParadeDB image', () => {
  it(
    'initialises a new database, which already has pg_search in schema paradedb, and verifies strictly',
    async () => {
      await withProject(async (project) => {
        expect(await extensionSchemas(project)).toMatchObject({
          vector: 'public',
          pg_search: 'paradedb',
        });

        await prisma(project, ['db', 'init']);

        expect(await signature(project)).toEqual([{ hash: headHash, invariants: [] }]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'takes a new database to the head with db migrate through the one-step migration',
    async () => {
      await withProject(async (project) => {
        await prisma(project, ['migration', 'plan', '--name', 'init']);

        await prisma(project, ['db', 'migrate']);

        expect(await appliedMigrations(project)).toEqual([
          PARADEDB_SEARCH_PATH_INSTALL_MIGRATION_NAME,
        ]);
        expect(await signature(project)).toEqual([{ hash: headHash, invariants: [] }]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'installs pg_search with db init in a database that has vector but not pg_search',
    async () => {
      await withProject(
        async (project) => {
          await query(project, 'CREATE EXTENSION vector');

          await prisma(project, ['db', 'init']);

          expect(await extensionSchemas(project)).toMatchObject({ pg_search: 'paradedb' });
          expect(await signature(project)).toEqual([{ hash: headHash, invariants: [] }]);
          await prisma(project, ['db', 'verify', '--strict']);
        },
        { template: 'template0' },
      );
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'cannot install pg_search in a database without vector, which pg_search requires; once this fails, DEVELOPING.md\'s "Known problems" entry is fixed',
    async () => {
      await withProject(
        async (project) => {
          const init = await prismaResult(project, ['db', 'init']);

          expect(init.exitCode).not.toBe(0);
          expect(`${init.stdout}${init.stderr}`).toContain(
            'required extension "vector" is not installed',
          );
        },
        { template: 'template0' },
      );
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'refuses a database whose search path does not find schema paradedb, naming it',
    async () => {
      await withProject(
        async (project) => {
          const init = await prismaResult(project, ['db', 'init']);
          const refusal =
            init.exitCode === 0 ? await prismaResult(project, ['db', 'verify', '--strict']) : init;

          expect(refusal.exitCode).not.toBe(0);
          expect(`${refusal.stdout}${refusal.stderr}`).toContain(
            'is installed in schema "paradedb", which is not on the search path',
          );
        },
        { paradeDbOnSearchPath: false },
      );
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'signs a database that has pg_search and no contract signature, which then verifies strictly',
    async () => {
      await withProject(async (project) => {
        await createApplicationTable(project);

        await prisma(project, ['db', 'sign']);

        expect(await signature(project)).toEqual([{ hash: headHash, invariants: [] }]);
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

        expect(await signature(project)).toEqual([
          { hash: headHash, invariants: [oldHeadInvariant] },
        ]);
        expect(await appliedMigrations(project)).toEqual([
          PARADEDB_FIRST_HEAD_INSTALL_MIGRATION_NAME,
        ]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'moves a database on the old head that lacks pg_search to the head, installing it in schema paradedb',
    async () => {
      await withProject(async (project) => {
        await signOnOldHead(project);
        await query(project, 'DROP EXTENSION pg_search');

        await prisma(project, ['db', 'migrate']);

        expect(await extensionSchemas(project)).toMatchObject({ pg_search: 'paradedb' });
        expect(await appliedMigrations(project)).toEqual([
          PARADEDB_FIRST_HEAD_INSTALL_MIGRATION_NAME,
        ]);
        expect(await signature(project)).toEqual([
          { hash: headHash, invariants: [oldHeadInvariant] },
        ]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    'moves a database whose contract signature declares pg_search in public to the head with a migration that has no operations',
    async () => {
      await withProject(async (project) => {
        await signOnOldHead(project);
        await query(project, 'UPDATE prisma.signatures SET core_hash = $1 WHERE space = $2', [
          publicHead,
          PARADEDB_SPACE_ID,
        ]);

        await prisma(project, ['db', 'migrate']);

        expect(migration(PARADEDB_SEARCH_PATH_MIGRATION_NAME).ops).toEqual([]);
        expect(await appliedMigrations(project)).toEqual([PARADEDB_SEARCH_PATH_MIGRATION_NAME]);
        expect((await signature(project))[0]?.hash).toBe(headHash);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );
});
