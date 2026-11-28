import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';
import { createDatabase } from '../support/paradedb-server';

const demoDirectory = fileURLToPath(new URL('../..', import.meta.url));

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

function run(command: string, args: readonly string[], databaseUrl: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      join(demoDirectory, 'node_modules', '.bin', command),
      [...args],
      { cwd: demoDirectory, env: { ...process.env, DATABASE_URL: databaseUrl } },
      (error, stdout, stderr) => {
        if (error === null) resolve();
        else reject(new Error(`${command} ${args.join(' ')} failed:\n${stdout}\n${stderr}`));
      },
    );
  });
}

export default async function setup(project: TestProject) {
  const database = await createDatabase();
  try {
    await run('prisma', ['db', 'init'], database.url);
    await run('tsx', ['scripts/seed.ts'], database.url);
  } catch (error) {
    await database.drop().catch(() => undefined);
    throw error;
  }
  project.provide('databaseUrl', database.url);
  return () => database.drop();
}
