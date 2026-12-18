/**
 * An application beside this package, run through the published `prisma` CLI against the ParadeDB image this repository pins: `db init` on a new database and `db sign` adopting a database that has `pg_search`. The application's contract declares `pg_search` in the unbound namespace (`test/fixtures/journey/contract.prisma`), as the user guide tells users to; the package declares no extension of its own.
 *
 * Facts about the image these tests follow: its bootstrap script installs `vector` and `pg_search` in `template1`, so a new database has both; `pg_search.control` names `schema = paradedb` and `requires = 'vector'`, so `pg_search` is always in schema `paradedb` and needs `vector`. The databases put `paradedb` on the search path unless a test says otherwise (see `../support/paradedb-server.ts`).
 *
 * Fails when `PARADEDB_URL` is not set or the server cannot be reached; the message says how to start the server this repository pins.
 */
import { copyFileSync } from 'node:fs';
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
    "SELECT space FROM prisma.signatures WHERE space <> '_prisma'",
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
