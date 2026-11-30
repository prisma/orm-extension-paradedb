import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applicationManifest, userLine } from './check-application.mjs';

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
