/**
 * An application that exports a contract written with `defineContract` and builds with `declaration: true` needs TypeScript to name every type the contract's inferred type mentions, through the export paths of the packages it installs. Each source in `declaration-emit/` imports this package by its published name, so it is checked against the built `dist`.
 *
 * The ORM packages are resolved through the links pnpm gives this package (`preserveSymlinks`), which is how TypeScript sees them when they are reachable from the application's own `node_modules`. Under pnpm's default layout an application does not have that, and declaration emit fails for any contract, with or without this package: that gap is DEVELOPING.md's "Declaration emit of an exported contract fails when pnpm installed the ORM packages", and `scripts/check-application.mjs` checks it in a real install.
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
  preserveSymlinks: true,
  types: [],
};

function declarationErrors(source: string): readonly string[] {
  const fileName = join(sourcesDirectory, source);
  const program = ts.createProgram([fileName], applicationOptions);
  const sourceFile = program.getSourceFile(fileName);
  const result = program.emit(sourceFile, () => {}, undefined, true);
  const diagnostics = [...ts.getPreEmitDiagnostics(program, sourceFile), ...result.diagnostics];
  return [
    ...new Set(
      diagnostics.map(
        (diagnostic) =>
          `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`,
      ),
    ),
  ];
}

describe('declaration emit of an exported contract that uses this package', () => {
  it('has a source per contract shape', () => {
    expect(sources).toEqual(['bm25-index.ts', 'mixed.ts', 'paradedb.ts']);
  });

  it.each(sources)(
    '%s',
    (source) => {
      expect(declarationErrors(source)).toEqual([]);
    },
    60_000,
  );
});
