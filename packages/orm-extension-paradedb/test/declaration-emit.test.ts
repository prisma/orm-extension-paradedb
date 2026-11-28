/**
 * An application that exports a contract written with `defineContract` and builds with `declaration: true` needs TypeScript to name every type the contract's inferred type mentions, through the export paths of the packages it installs. Each source in `declaration-emit/` imports this package by its published name, so it is checked against the built `dist`, as an application sees it.
 *
 * Installed by pnpm, the ORM's own packages already leave types TypeScript cannot name, in a contract that uses no extension (DEVELOPING.md, "Gaps in the published packages"). So each contract that uses this package is compared with the same contract without it: this package must add no type that cannot be named.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const sourcesDirectory = fileURLToPath(new URL('declaration-emit', import.meta.url));
const sources = readdirSync(sourcesDirectory)
  .filter((name) => name.endsWith('.ts'))
  .sort();

const applicationOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  strict: true,
  exactOptionalPropertyTypes: true,
  declaration: true,
  emitDeclarationOnly: true,
  skipLibCheck: true,
  resolveJsonModule: true,
  types: [],
};

const withoutThisPackage: Record<string, string> = {
  'bm25-index.ts': 'plain.ts',
  'mixed.ts': 'pgvector.ts',
  'paradedb.ts': 'plain.ts',
};

function declarationErrors(source: string): readonly string[] {
  const fileName = join(sourcesDirectory, source);
  const program = ts.createProgram([fileName], applicationOptions);
  const sourceFile = program.getSourceFile(fileName);
  const result = program.emit(sourceFile, () => {}, undefined, true);
  const diagnostics = [...ts.getPreEmitDiagnostics(program, sourceFile), ...result.diagnostics];
  return [
    ...new Set(
      diagnostics.map((diagnostic) =>
        `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`
          .replace(/inferred type of '[^']+'/, 'inferred type of the contract')
          .replace(/'\.pnpm\/[^/]+\/node_modules\//, "'"),
      ),
    ),
  ].sort();
}

describe('declaration emit of an exported contract that uses this package', () => {
  it('has a source per contract shape, and one without this package to compare each with', () => {
    expect(sources).toEqual([
      'bm25-index.ts',
      'mixed.ts',
      'paradedb.ts',
      'pgvector.ts',
      'plain.ts',
    ]);
  });

  it.each(Object.entries(withoutThisPackage))(
    '%s adds no type that cannot be named to %s',
    (source, baseline) => {
      const withoutIt = declarationErrors(baseline);
      const added = declarationErrors(source).filter((error) => !withoutIt.includes(error));
      expect(added).toEqual([]);
    },
    60_000,
  );
});
