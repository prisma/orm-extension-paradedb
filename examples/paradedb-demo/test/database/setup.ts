import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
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

function run(
  cwd: string,
  command: string,
  args: readonly string[],
  databaseUrl: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      join(demoDirectory, 'node_modules', '.bin', command),
      [...args],
      { cwd, env: { ...process.env, DATABASE_URL: databaseUrl } },
      (error, stdout, stderr) => {
        if (error === null) resolve();
        else reject(new Error(`${command} ${args.join(' ')} failed:\n${stdout}\n${stderr}`));
      },
    );
  });
}

/**
 * `db init` records the application's migration in `migrations/`, so it runs in a copy of the demo's project files, which leaves the demo's own folder as it is. The copy is inside the demo, which git ignores as `.scratch`, so that its config resolves the demo's dependencies.
 */
function copyProjectFiles(): string {
  const scratch = join(demoDirectory, '.scratch');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'database-test-'));
  for (const path of ['prisma.config.ts', 'prisma', 'src/prisma', 'migrations']) {
    cpSync(join(demoDirectory, path), join(directory, path), { recursive: true });
  }
  return directory;
}

export default async function setup(project: TestProject) {
  const database = await createDatabase();
  const projectDirectory = copyProjectFiles();
  try {
    await run(projectDirectory, 'prisma', ['db', 'init'], database.url);
    await run(demoDirectory, 'tsx', ['scripts/seed.ts'], database.url);
  } catch (error) {
    await database.drop().catch(() => undefined);
    throw error;
  } finally {
    rmSync(projectDirectory, { recursive: true, force: true });
  }
  project.provide('databaseUrl', database.url);
  return () => database.drop();
}
