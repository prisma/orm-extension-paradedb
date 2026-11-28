import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { differences, listedEntrypoints, ormEntrypoints } from './check-entrypoint-list.mjs';

describe('ormEntrypoints', () => {
  it('reads ORM subpaths, not extensions, other packages or strings', () => {
    deepStrictEqual(
      ormEntrypoints(
        "import a from '@prisma/orm-postgres/config';\nimport type { B } from '@prisma/orm-framework/utils/casts';\nimport c from '@prisma/orm-extension-pgvector/pack';\nimport d from 'arktype';\nconst e = \"import x from '@prisma/orm-postgres/static'\";",
      ),
      ['@prisma/orm-postgres/config', '@prisma/orm-framework/utils/casts'],
    );
  });
});

describe('listedEntrypoints', () => {
  it('reads the list between its markers', () => {
    deepStrictEqual(
      listedEntrypoints(
        'x\n<!-- entrypoints:shipped -->\n- `@prisma/orm-a/b`\n- `@prisma/orm-c/d`\n<!-- /entrypoints:shipped -->\n',
        'shipped',
      ),
      ['@prisma/orm-a/b', '@prisma/orm-c/d'],
    );
  });

  it('is null without the markers', () => {
    deepStrictEqual(listedEntrypoints('x', 'shipped'), null);
  });
});

describe('differences', () => {
  it('names entries imported but not listed, and listed but not imported', () => {
    deepStrictEqual(differences('shipped', ['a', 'b'], ['b', 'c']), [
      'shipped: c is imported but not listed',
      'shipped: a is listed but not imported',
    ]);
  });
});
