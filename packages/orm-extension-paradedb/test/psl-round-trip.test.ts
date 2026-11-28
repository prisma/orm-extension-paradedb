import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDirectory, runPrisma, withScratchDirectory } from './support/prisma-cli';

describe("the extension's own contract", () => {
  it('prints as PSL that emits the committed contract', async () => {
    await withScratchDirectory(async (directory) => {
      const print = await runPrisma(packageDirectory, [
        'contract',
        'print',
        '--output',
        join(directory, 'printed.prisma'),
      ]);
      expect(print.exitCode, print.stderr).toBe(0);

      copyFileSync(
        join(packageDirectory, 'test', 'fixtures', 'round-trip', 'prisma.config.ts'),
        join(directory, 'prisma.config.ts'),
      );
      const emit = await runPrisma(directory, [
        'contract',
        'emit',
        '--config',
        'prisma.config.ts',
        '--output-path',
        'out',
      ]);
      expect(emit.exitCode, emit.stderr).toBe(0);

      expect(JSON.parse(readFileSync(join(directory, 'out', 'contract.json'), 'utf8'))).toEqual(
        JSON.parse(readFileSync(join(packageDirectory, 'src', 'contract.json'), 'utf8')),
      );
    });
  }, 60_000);
});
