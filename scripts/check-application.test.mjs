import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applicationManifest, declaresExtension, userLine } from './check-application.mjs';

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

describe('declaresExtension', () => {
  const contractWith = (key) => ({
    storage: {
      namespaces: {
        public: { entries: { table: {} } },
        [key]: { entries: { extension: { pg_search: { kind: 'extension', name: 'pg_search' } } } },
      },
    },
  });

  it('finds the extension whatever the namespace key, and not one the contract lacks', () => {
    deepStrictEqual(
      [
        declaresExtension(contractWith('__unbound__'), 'pg_search'),
        declaresExtension(contractWith('unbound'), 'pg_search'),
        declaresExtension(contractWith('unbound'), 'vector'),
        declaresExtension({ storage: { namespaces: {} } }, 'pg_search'),
      ],
      [true, true, false, false],
    );
  });
});
