import { randomBytes } from 'node:crypto';
import pg from 'pg';

const LOCAL_SERVER_URL = 'postgres://postgres:postgres@localhost:5434/postgres';
const HOW_TO_START = `These tests need a ParadeDB server. Start the one this repository pins with \`docker compose up --detach --wait\` at the repository root, and set PARADEDB_URL="${LOCAL_SERVER_URL}".`;

/** The URL of the ParadeDB server `PARADEDB_URL` names. Throws, saying how to start one, when it is not set. */
export function requireParadeDbServerUrl(): string {
  const url = process.env['PARADEDB_URL'];
  if (url !== undefined && url.length > 0) return url;
  throw new Error(`PARADEDB_URL is not set. ${HOW_TO_START}`);
}

function describeError(error: unknown): string {
  if (error instanceof AggregateError) return error.errors.map(describeError).join('; ');
  return error instanceof Error ? error.message : String(error);
}

/** Runs `fn` with a client connected to `url`, and closes it afterwards. Throws, saying how to start a server, when it cannot connect. */
export async function withClient<T>(
  url: string,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      `Cannot connect to the ParadeDB server at PARADEDB_URL (${describeError(error)}). ${HOW_TO_START}`,
    );
  }
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export interface DatabaseOptions {
  /**
   * `template1` (the default) is what a new database on the ParadeDB image is copied from: the image's bootstrap script installs `vector` and `pg_search` in it. `template0` has no extension.
   */
  readonly template?: 'template0' | 'template1';
  /**
   * The image installs `pg_search` in schema `paradedb`, which its control file names, and the extension is found through the search path, so the database puts `paradedb` on it, as the package's README tells users to. `false` leaves PostgreSQL's default search path.
   */
  readonly paradeDbOnSearchPath?: boolean;
}

export interface TestDatabase {
  readonly url: string;
  drop(): Promise<void>;
}

/** Creates a database of its own on the server `PARADEDB_URL` names. */
export async function createDatabase(options: DatabaseOptions = {}): Promise<TestDatabase> {
  const serverUrl = requireParadeDbServerUrl();
  const name = `paradedb_test_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
  await withClient(serverUrl, async (client) => {
    await client.query(`CREATE DATABASE "${name}" TEMPLATE ${options.template ?? 'template1'}`);
    if (options.paradeDbOnSearchPath ?? true) {
      await client.query(`ALTER DATABASE "${name}" SET search_path TO "$user", public, paradedb`);
    }
  });
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      await withClient(serverUrl, (client) =>
        client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
      );
    },
  };
}

/** Runs `fn` with a database of its own, and drops the database afterwards, whether `fn` passes or fails. */
export async function withDatabase<T>(
  fn: (url: string) => Promise<T>,
  options: DatabaseOptions = {},
): Promise<T> {
  const database = await createDatabase(options);
  let result: T;
  try {
    result = await fn(database.url);
  } catch (error) {
    await database.drop().catch(() => undefined);
    throw error;
  }
  await database.drop();
  return result;
}
