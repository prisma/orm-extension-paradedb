/**
 * An application beside this package, run through the published `prisma` CLI against the ParadeDB image this repository pins: `db init` on a new database, `db sign` adopting a database that has `pg_search`, and the upgrade of a database that a version with a contract space set up. The application's contract declares `pg_search` in the unbound namespace (`test/fixtures/journey/contract.prisma`), as the user guide tells users to; the package declares no extension of its own.
 *
 * Facts about the image these tests follow: its bootstrap script installs `vector` and `pg_search` in `template1`, so a new database has both; `pg_search.control` names `schema = paradedb` and `requires = 'vector'`, so `pg_search` is always in schema `paradedb` and needs `vector`. The databases put `paradedb` on the search path unless a test says otherwise (see `../support/paradedb-server.ts`).
 *
 * Fails when `PARADEDB_URL` is not set or the server cannot be reached; the message says how to start the server this repository pins.
 */
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type DatabaseOptions, withClient, withDatabase } from '../support/paradedb-server';
import {
  type CliResult,
  packageDirectory,
  runPrisma,
  withScratchDirectory,
} from '../support/prisma-cli';

const JOURNEY_TIMEOUT = 120_000;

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

async function signedSpaces(project: Project): Promise<readonly string[]> {
  const result = await query(
    project,
    "SELECT space FROM prisma.signatures WHERE space <> '_prisma' ORDER BY space",
  );
  return result.rows.map((row) => row.space);
}

async function createApplicationTable(project: Project): Promise<void> {
  await query(
    project,
    'CREATE TABLE "user" (id integer NOT NULL, email text NOT NULL, PRIMARY KEY (id))',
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

        expect(await signedSpaces(project)).toEqual(['app']);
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
          expect(await signedSpaces(project)).toEqual(['app']);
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

        expect(await signedSpaces(project)).toEqual(['app']);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );
});

const UPGRADE_FIXTURE = join(packageDirectory, 'test', 'fixtures', 'upgrade');
const OLD_HEAD_SNAPSHOT = join(
  UPGRADE_FIXTURE,
  'migrations',
  'snapshots',
  '9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230',
  'contract.json',
);

/** The contract the project's one application migration ends at, which its `db` ref names, as a project's ref does once it has deployed. */
function appHead(directory: string): string {
  const appMigrations = join(directory, 'migrations', 'app');
  const [migration] = readdirSync(appMigrations).filter((name) => /^\d/.test(name));
  if (migration === undefined) throw new Error('the project has no application migration');
  return JSON.parse(readFileSync(join(appMigrations, migration, 'migration.json'), 'utf8')).to;
}

/**
 * A project and database as version `8.0.0-rc.29` of this package, the last with a contract space, left them: the application's own migration applied, a `paradedb` contract signature row at that version's head, its pinned folder `migrations/paradedb/` and the head's snapshot. The rows and files are the ones that version wrote (`test/fixtures/upgrade/`); the application contract does not declare `pg_search` yet.
 */
function withOldHeadProject(fn: (project: Project) => Promise<void>): Promise<void> {
  return withDatabase((url) =>
    withScratchDirectory(async (directory) => {
      copyFileSync(
        join(packageDirectory, 'test', 'fixtures', 'journey', 'prisma.config.ts'),
        join(directory, 'prisma.config.ts'),
      );
      copyFileSync(join(UPGRADE_FIXTURE, 'contract.prisma'), join(directory, 'contract.prisma'));
      const project = { directory, url };
      await prisma(project, ['contract', 'emit']);
      await prisma(project, ['migration', 'plan', '--name', 'init']);
      await prisma(project, ['db', 'migrate']);
      await prisma(project, ['migration', 'ref', 'set', 'db', appHead(directory)]);

      cpSync(join(UPGRADE_FIXTURE, 'migrations'), join(directory, 'migrations'), {
        recursive: true,
      });
      const oldHead = JSON.parse(readFileSync(OLD_HEAD_SNAPSHOT, 'utf8'));
      await query(
        project,
        'INSERT INTO prisma.signatures (space, core_hash, profile_hash, invariants, signed_at) VALUES ($1, $2, $3, $4::text[], now())',
        [
          'paradedb',
          oldHead.storage.storageHash,
          oldHead.profileHash,
          ['paradedb:install-pg-search-v1'],
        ],
      );
      await query(project, 'INSERT INTO "user" (id, email) VALUES (1, \'ada@example.com\')');
      await fn(project);
    }),
  );
}

async function upgrade(project: Project): Promise<void> {
  copyFileSync(
    join(packageDirectory, 'test', 'fixtures', 'journey', 'contract.prisma'),
    join(project.directory, 'contract.prisma'),
  );
  await prisma(project, ['contract', 'emit']);
  expect(existsSync(join(project.directory, 'migrations', 'paradedb'))).toBe(false);
  await prisma(project, ['migration', 'plan', '--name', 'declare_pg_search']);
  await prisma(project, ['db', 'migrate']);
}

describe('the upgrade of a database that a version with a contract space set up', () => {
  it(
    'keeps pg_search and the data, and removes the old paradedb signature row',
    async () => {
      await withOldHeadProject(async (project) => {
        expect(await signedSpaces(project)).toEqual(['app', 'paradedb']);

        await upgrade(project);

        expect(await signedSpaces(project)).toEqual(['app']);
        expect(await extensionSchemas(project)).toMatchObject({ pg_search: 'paradedb' });
        expect((await query(project, 'SELECT id, email FROM "user"')).rows).toEqual([
          { id: 1, email: 'ada@example.com' },
        ]);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );

  it(
    "creates pg_search in schema paradedb with the application's migration when the database lacks it",
    async () => {
      await withOldHeadProject(async (project) => {
        await query(project, 'DROP EXTENSION pg_search');
        expect(await extensionSchemas(project)).toMatchObject({ vector: 'public' });

        await upgrade(project);

        expect(await extensionSchemas(project)).toMatchObject({ pg_search: 'paradedb' });
        expect(await signedSpaces(project)).toEqual(['app']);
        await prisma(project, ['db', 'verify', '--strict']);
      });
    },
    JOURNEY_TIMEOUT,
  );
});
