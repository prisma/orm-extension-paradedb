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
  it('separates TS2742 from other errors', () => {
    const { other, unnameable } = declarationErrors(
      "prisma/plain.ts(4,14): error TS2742: The inferred type of 'plain' cannot be named.\nprisma/contract.ts(1,1): error TS2307: Cannot find module 'x'.\n",
    );
    deepStrictEqual(
      [other.map(({ code }) => code), unnameable.map(({ file }) => file)],
      [['TS2307'], ['prisma/plain.ts']],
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
