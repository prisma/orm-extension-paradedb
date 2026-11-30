import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applicationManifest, declarationErrors, userLine } from './check-application.mjs';

describe('applicationManifest', () => {
  it("lists the facade, the facade's required peers, the tarball and the CLI", () => {
    const manifest = applicationManifest({
      extension: { name: '@prisma/orm-extension-paradedb' },
      facade: {
        peerDependencies: { '@prisma/orm-framework': '8.0.1', pg: '^8.22.0', typescript: '>=5.9' },
        peerDependenciesMeta: { typescript: { optional: true } },
      },
      tarball: '/packs/x.tgz',
      installedVersion: (name) => `${name}-installed`,
      devVersion: () => '8.0.1',
    });
    deepStrictEqual(manifest.dependencies, {
      '@prisma/orm-extension-paradedb': 'file:/packs/x.tgz',
      '@prisma/orm-framework': '^8.0.1',
      '@prisma/orm-postgres': '^8.0.1',
      pg: '^8.22.0',
    });
    deepStrictEqual(Object.keys(manifest.devDependencies), [
      '@prisma/cli-engine',
      '@types/node',
      'prisma',
      'typescript',
    ]);
  });
});

describe('declarationErrors', () => {
  it('separates the recorded gap in the bm25 contract from every other error', () => {
    const { other, gap } = declarationErrors(
      [
        "prisma/contract.ts(5,14): error TS2742: The inferred type of 'contract' cannot be named without a reference to '.pnpm/x/node_modules/@prisma/orm-family-sql/contract/index-types'.",
        "prisma/contract.ts(5,14): error TS2742: The inferred type of 'contract' cannot be named without a reference to '.pnpm/x/node_modules/@prisma/orm-framework/contract/types'.",
        "prisma/plain.ts(4,14): error TS2742: The inferred type of 'plain' cannot be named without a reference to '.pnpm/x/node_modules/@prisma/orm-family-sql/contract/index-types'.",
        "prisma/contract.ts(1,1): error TS2307: Cannot find module 'x'.",
        "error TS5023: Unknown compiler option 'x'.",
      ].join('\n'),
    );
    deepStrictEqual(
      [
        gap.map(({ file }) => file),
        other.map(({ file, code }) => `${file ?? '(no file)'} ${code}`),
      ],
      [
        ['prisma/contract.ts'],
        [
          'prisma/contract.ts TS2742',
          'prisma/plain.ts TS2742',
          'prisma/contract.ts TS2307',
          '(no file) TS5023',
        ],
      ],
    );
  });
});

describe('userLine', () => {
  it('pins exactly on release candidates and development builds, and writes ranges from release 8.0', () => {
    deepStrictEqual(['8.0.0-rc.25-dev.25', '8.0.1-dev.3', '8.0.1', '8.0.1-ea.0'].map(userLine), [
      '8.0.0-rc.25-dev.25',
      '8.0.1-dev.3',
      '^8.0.1',
      '~8.0.1-ea.0',
    ]);
  });
});
