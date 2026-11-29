import { deepStrictEqual, throws } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cliOverrides, ormPackageNames, rewriteManifest } from './use-orm-dev.mjs';

const SELF = '@prisma/orm-extension-paradedb';
const DEV = '8.0.1-dev.4';

describe('ormPackageNames', () => {
  it('collects the ORM packages of every manifest and field, without this package', () => {
    deepStrictEqual(
      ormPackageNames(
        [
          { peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.25', typescript: '>=5.9' } },
          {
            dependencies: { [SELF]: 'workspace:*', '@prisma/orm-postgres': '8.0.0-rc.25' },
            devDependencies: { '@prisma/orm-framework': '8.0.0-rc.25', prisma: 'catalog:' },
          },
        ],
        SELF,
      ),
      ['@prisma/orm-framework', '@prisma/orm-postgres'],
    );
  });
});

describe('rewriteManifest', () => {
  it('sets each ORM entry to its dev version and leaves everything else', () => {
    deepStrictEqual(
      rewriteManifest(
        {
          name: SELF,
          dependencies: { arktype: 'catalog:' },
          devDependencies: { '@prisma/orm-framework': '8.0.0-rc.25', vitest: 'catalog:' },
          peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.25', typescript: '>=5.9' },
        },
        { '@prisma/orm-framework': DEV },
      ),
      {
        name: SELF,
        dependencies: { arktype: 'catalog:' },
        devDependencies: { '@prisma/orm-framework': DEV, vitest: 'catalog:' },
        peerDependencies: { '@prisma/orm-framework': DEV, typescript: '>=5.9' },
      },
    );
  });
});

describe('cliOverrides', () => {
  const versions = { '@prisma/orm-framework': DEV, '@prisma/orm-toolchain': DEV };

  it('overrides each ORM package the CLI depends on, and keeps unrelated overrides', () => {
    deepStrictEqual(
      cliOverrides(
        { 'prisma>@prisma/orm-framework': '8.0.0-rc.25-dev.25', 'some>thing': '1.0.0' },
        ['@prisma/orm-toolchain', '@prisma/orm-framework', 'execa'],
        versions,
      ),
      {
        'some>thing': '1.0.0',
        'prisma>@prisma/orm-framework': DEV,
        'prisma>@prisma/orm-toolchain': DEV,
      },
    );
  });

  it('drops a CLI override for a package the CLI no longer depends on', () => {
    deepStrictEqual(
      cliOverrides({ 'prisma>@prisma/orm-gone': '1.0.0' }, ['@prisma/orm-framework'], versions),
      { 'prisma>@prisma/orm-framework': DEV },
    );
  });

  it('refuses a CLI dependency the workspace does not install', () => {
    throws(() => cliOverrides({}, ['@prisma/orm-family-sql'], versions), /no workspace manifest/);
  });
});
