import { randomBytes } from 'node:crypto';
import pg from 'pg';

const LOCAL_SERVER_URL = 'postgres://postgres:postgres@localhost:5434/postgres';
const HOW_TO_START = `These tests need a ParadeDB server. Start the one this repository pins with \`docker compose up -d --wait\` in examples/paradedb-demo, and set PARADEDB_URL="${LOCAL_SERVER_URL}".`;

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

/**
 * Runs `fn` with a new, empty database of its own on the server `PARADEDB_URL` names, and drops the database afterwards. The database is copied from `template0`, because the ParadeDB image may install its extensions in `template1`.
 */
export async function withDatabase<T>(fn: (url: string) => Promise<T>): Promise<T> {
  const serverUrl = requireParadeDbServerUrl();
  const name = `paradedb_test_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
  await withClient(serverUrl, (client) =>
    client.query(`CREATE DATABASE "${name}" TEMPLATE template0`),
  );
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const drop = () =>
    withClient(serverUrl, (client) =>
      client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
    );
  let result: T;
  try {
    result = await fn(url.toString());
  } catch (error) {
    await drop().catch(() => undefined);
    throw error;
  }
  await drop();
  return result;
}
