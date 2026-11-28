import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const demoDirectory = fileURLToPath(new URL('..', import.meta.url));

function prisma(cwd: string, args: readonly string[]) {
  return new Promise<{ readonly exitCode: number; readonly output: string }>((resolve) => {
    execFile(
      join(demoDirectory, 'node_modules', '.bin', 'prisma'),
      [...args],
      { cwd },
      (error, stdout, stderr) => {
        resolve({ exitCode: error === null ? 0 : 1, output: `${stdout}\n${stderr}` });
      },
    );
  });
}

async function withPrintedContract(fn: (directory: string) => Promise<void>): Promise<void> {
  const scratch = join(demoDirectory, '.scratch');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'round-trip-'));
  try {
    const print = await prisma(demoDirectory, [
      'contract',
      'print',
      '--output',
      join(directory, 'printed.prisma'),
    ]);
    expect(print.exitCode, print.output).toBe(0);
    expect(readFileSync(join(directory, 'printed.prisma'), 'utf8')).toContain('type: "bm25"');
    await fn(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function emitWith(directory: string, fixture: string) {
  copyFileSync(
    join(demoDirectory, 'test', 'fixtures', fixture, 'prisma.config.ts'),
    join(directory, 'prisma.config.ts'),
  );
  return prisma(directory, [
    'contract',
    'emit',
    '--config',
    'prisma.config.ts',
    '--output-path',
    'out',
  ]);
}

describe("the demo's contract, with a bm25 index", () => {
  it('prints as PSL that emits the committed contract', async () => {
    await withPrintedContract(async (directory) => {
      const emit = await emitWith(directory, 'round-trip');
      expect(emit.exitCode, emit.output).toBe(0);
      expect(JSON.parse(readFileSync(join(directory, 'out', 'contract.json'), 'utf8'))).toEqual(
        JSON.parse(readFileSync(join(demoDirectory, 'src', 'prisma', 'contract.json'), 'utf8')),
      );
    });
  }, 60_000);

  it("is still refused as PSL through the facade's defineConfig, the gap DEVELOPING.md records; once this fails, use the facade in test/fixtures/round-trip and remove the gap's entry", async () => {
    await withPrintedContract(async (directory) => {
      const emit = await emitWith(directory, 'facade');
      expect(emit.exitCode).not.toBe(0);
      expect(emit.output).toContain('uses unregistered index type "bm25"');
    });
  }, 60_000);
});
