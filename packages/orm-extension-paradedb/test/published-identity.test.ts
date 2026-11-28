import { readFileSync } from 'node:fs';
import { prisma7PostgresBinding } from '@prisma/orm-target-postgres/target/prisma7-binding';
import { describe, expect, it } from 'vitest';
import paradedb from '../src/exports/control';

const manifest: { readonly name: string; readonly exports: Record<string, string> } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);

describe('the names applications and the ORM depend on', () => {
  it("keeps the space id paradedb, which names applications' migrations/paradedb/ folder and the marker rows of existing databases", () => {
    expect(paradedb.id).toBe('paradedb');
    expect(paradedb.contractSpace?.contractJson.storage.namespaces).toHaveProperty('__unbound__');
  });

  it("matches the ORM's Prisma 7 binding, which adopts a pg_search extension as this package's /control default export with the space id paradedb", () => {
    expect(prisma7PostgresBinding.extensions.packs['pg_search']).toEqual({
      id: paradedb.id,
      importName: 'paradedb',
      importPath: `${manifest.name}/control`,
    });
    expect(Object.keys(manifest.exports)).toContain('./control');
  });
});
