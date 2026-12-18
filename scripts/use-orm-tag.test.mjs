import { deepStrictEqual, throws } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cliOverrides,
  ormPackageNames,
  releaseAgeExclusions,
  rewriteManifest,
  workspaceRewrite,
} from './use-orm-tag.mjs';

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
  it('sets each ORM entry to its new version and leaves everything else', () => {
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

  it("moves an override of an ORM package of the CLI's own dependency to the new version", () => {
    deepStrictEqual(
      cliOverrides(
        { '@prisma/composer-prisma-cloud>@prisma/orm-toolchain': '8.0.1-dev.1' },
        ['@prisma/orm-toolchain'],
        versions,
      ),
      {
        '@prisma/composer-prisma-cloud>@prisma/orm-toolchain': DEV,
        'prisma>@prisma/orm-toolchain': DEV,
      },
    );
  });

  it('refuses a CLI dependency the workspace does not install', () => {
    throws(() => cliOverrides({}, ['@prisma/orm-family-sql'], versions), /no workspace manifest/);
  });
});

describe('releaseAgeExclusions', () => {
  it('adds each name once', () => {
    deepStrictEqual(
      releaseAgeExclusions(
        ['prisma', '@prisma/orm-framework'],
        ['@prisma/orm-framework', '@prisma/orm-toolchain'],
      ),
      ['@prisma/orm-framework', '@prisma/orm-toolchain', 'prisma'],
    );
  });
});

describe('workspaceRewrite', () => {
  const workspace = {
    catalog: { prisma: '8.0.0-rc.36', '@prisma/cli-engine': '0.10.4', vitest: '5.0.0' },
    overrides: { 'prisma>@prisma/orm-toolchain': '8.0.0-rc.25-dev.25', 'other>x': '1.0.0' },
  };
  const cli = {
    version: '8.0.0-rc.40',
    dependencies: {
      '@prisma/orm-toolchain': '8.0.0-rc.30',
      '@prisma/orm-framework': '8.0.0-rc.30',
      '@prisma/cli-engine': '0.11.0',
      execa: '^9.0.0',
    },
  };

  it('for the dev builds, overrides the CLI copy and excludes the rewritten packages from the release age, even with no exclusions left', () => {
    deepStrictEqual(
      workspaceRewrite({
        workspace,
        versions: { '@prisma/orm-framework': DEV, '@prisma/orm-toolchain': DEV },
        cli,
        asApplication: false,
      }),
      {
        catalog: workspace.catalog,
        overrides: {
          'other>x': '1.0.0',
          'prisma>@prisma/orm-framework': DEV,
          'prisma>@prisma/orm-toolchain': DEV,
        },
        minimumReleaseAgeExclude: ['@prisma/orm-framework', '@prisma/orm-toolchain'],
      },
    );
  });

  it('as an application, takes the newest CLI and its engine, and drops the CLI overrides', () => {
    deepStrictEqual(
      workspaceRewrite({
        workspace: { ...workspace, minimumReleaseAgeExclude: ['@prisma/orm-framework'] },
        versions: { '@prisma/orm-framework': '8.0.0-rc.30' },
        cli,
        asApplication: true,
      }),
      {
        catalog: { prisma: '8.0.0-rc.40', '@prisma/cli-engine': '0.11.0', vitest: '5.0.0' },
        overrides: { 'other>x': '1.0.0' },
        minimumReleaseAgeExclude: ['@prisma/cli-engine', '@prisma/orm-framework', 'prisma'],
      },
    );
  });
});
