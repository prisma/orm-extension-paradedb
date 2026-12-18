import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cliOverrideProblems,
  installSettingProblems,
  lockfileProblems,
  ormVersionProblems,
  privatePackageProblems,
  publishedPackageProblems,
  rangeAccepts,
  takesExactPin,
} from './check-manifests.mjs';

const VERSION = '8.0.0-rc.25-dev.25';
const SELF = '@prisma/orm-extension-paradedb';
const DIRECTORY = 'packages/orm-extension-paradedb';
const URL = 'https://github.com/prisma/orm-extension-paradedb.git';

function manifest(peer, development, extra = {}) {
  return {
    name: SELF,
    license: 'Apache-2.0',
    keywords: ['prisma-orm-extension'],
    repository: { type: 'git', url: URL, directory: DIRECTORY },
    devDependencies: { '@prisma/orm-framework': development },
    peerDependencies: { '@prisma/orm-framework': peer, typescript: '>=5.9' },
    peerDependenciesMeta: { typescript: { optional: true } },
    ...extra,
  };
}

const problemsOf = (m) => publishedPackageProblems(m, DIRECTORY, URL, 'Apache-2.0');

describe('privatePackageProblems', () => {
  it('refuses @internal and @repo packages in any dependency field', () => {
    deepStrictEqual(
      privatePackageProblems({
        dependencies: { '@internal/utils': '1.0.0', arktype: '2.0.0' },
        devDependencies: { '@repo/test-utils': 'workspace:*' },
      }).length,
      2,
    );
  });
});

describe('ormVersionProblems', () => {
  const versions = { '@prisma/orm-framework': VERSION };

  it('accepts the version the published package develops against', () => {
    deepStrictEqual(
      ormVersionProblems({ dependencies: { '@prisma/orm-framework': VERSION } }, versions, SELF),
      [],
    );
  });

  it('refuses another version, and an ORM package the published package does not develop against', () => {
    deepStrictEqual(
      ormVersionProblems(
        {
          dependencies: { '@prisma/orm-framework': '8.0.0-rc.24' },
          devDependencies: { '@prisma/orm-postgres': VERSION },
        },
        versions,
        SELF,
      ).length,
      2,
    );
  });

  it('accepts a range that accepts the development version, as an application writes it', () => {
    deepStrictEqual(
      ormVersionProblems(
        { dependencies: { '@prisma/orm-framework': '^8.0.1' } },
        { '@prisma/orm-framework': '~8.0.1' },
        SELF,
      ),
      [],
    );
  });

  it('refuses a range while the development version takes the exact-pin rule', () => {
    deepStrictEqual(
      ormVersionProblems(
        { dependencies: { '@prisma/orm-framework': `^${VERSION}` } },
        versions,
        SELF,
      ).length,
      1,
    );
  });

  it("ignores this repository's own package", () => {
    deepStrictEqual(
      ormVersionProblems({ dependencies: { [SELF]: 'workspace:*' } }, versions, SELF),
      [],
    );
  });
});

describe('publishedPackageProblems on the 8.0 release candidates', () => {
  it('accepts the exact version as peer and development dependency', () => {
    deepStrictEqual(problemsOf(manifest(VERSION, VERSION)), []);
  });

  it('accepts a plain release candidate as peer and development dependency', () => {
    deepStrictEqual(problemsOf(manifest('8.0.0-rc.26', '8.0.0-rc.26')), []);
  });

  it('refuses a missing license, repository, keyword and TypeScript peer', () => {
    deepStrictEqual(
      problemsOf({
        ...manifest(VERSION, VERSION),
        license: undefined,
        keywords: [],
        repository: { type: 'git', url: URL, directory: 'elsewhere' },
        peerDependencies: { '@prisma/orm-framework': VERSION },
      }).length,
      4,
    );
  });

  it('refuses a peer that differs from its development dependency', () => {
    deepStrictEqual(problemsOf(manifest(VERSION, '8.0.0-rc.24')).length, 2);
  });

  it('refuses a range of release candidates', () => {
    deepStrictEqual(problemsOf(manifest(`^${VERSION}`, `^${VERSION}`)).length, 2);
  });

  it('refuses a peer that is not a development dependency', () => {
    deepStrictEqual(problemsOf({ ...manifest(VERSION, VERSION), devDependencies: {} }).length, 1);
  });

  it('refuses an ORM package under dependencies or optionalDependencies', () => {
    deepStrictEqual(
      problemsOf(
        manifest(VERSION, VERSION, {
          dependencies: { '@prisma/orm-toolchain': VERSION },
          optionalDependencies: { '@prisma/orm-postgres': VERSION },
        }),
      ).length,
      2,
    );
  });
});

describe('publishedPackageProblems on an ORM development build', () => {
  it('accepts the exact build as peer and development dependency', () => {
    deepStrictEqual(problemsOf(manifest('8.0.1-dev.3', '8.0.1-dev.3')), []);
  });

  it('refuses a range on a development build', () => {
    deepStrictEqual(problemsOf(manifest('^8.0.1-dev.3', '~8.0.1-dev.3')).length, 3);
  });
});

describe('publishedPackageProblems from release 8.0', () => {
  it('accepts the flow at release 8.0: a caret peer and a tilde development dependency', () => {
    deepStrictEqual(problemsOf(manifest('^8.0.1', '~8.0.1')), []);
  });

  it('accepts a tilde peer for a package below GA', () => {
    deepStrictEqual(problemsOf(manifest('~8.0.1-ea.0', '~8.0.1-ea.0')), []);
  });

  it('accepts a later release under the same caret', () => {
    deepStrictEqual(problemsOf(manifest('^8.0.1', '~8.2.0')), []);
  });

  it('refuses a development dependency without a tilde', () => {
    deepStrictEqual(problemsOf(manifest('^8.0.1', '^8.0.1')).length, 1);
  });

  it('refuses a peer that does not accept the development dependency', () => {
    deepStrictEqual(problemsOf(manifest('~8.1.0', '~8.2.0')).length, 1);
  });
});

describe('takesExactPin', () => {
  it('applies to pre-releases of 8.0.0 and to development builds, not to releases', () => {
    deepStrictEqual(
      [
        '8.0.0-rc.25',
        '8.0.0-rc.25-dev.25',
        '8.0.1-dev.3',
        '8.1.0-dev.4',
        '8.0.1',
        '8.0.1-ea.0',
        '~8.0.1',
      ].map(takesExactPin),
      [true, true, true, true, false, false, false],
    );
  });
});

describe('rangeAccepts', () => {
  it("follows npm's rules for carets, tildes and prereleases", () => {
    deepStrictEqual(
      [
        rangeAccepts('^8.0.1', '8.4.2'),
        rangeAccepts('^8.0.1', '9.0.0'),
        rangeAccepts('~8.1.0', '8.1.5'),
        rangeAccepts('~8.1.0', '8.2.0'),
        rangeAccepts('~8.0.1-ea.0', '8.0.1-ea.3'),
        rangeAccepts('^8.0.1', '8.0.2-ea.0'),
        rangeAccepts('8.0.1', '8.0.1'),
      ],
      [true, false, true, false, true, false, false],
    );
  });
});

describe('cliOverrideProblems', () => {
  const developed = { '@prisma/orm-framework': '^8.0.1' };
  const installed = { '@prisma/orm-framework': '8.0.1' };

  it('accepts an override equal to the installed version that the CLI still needs', () => {
    deepStrictEqual(
      cliOverrideProblems(
        { 'prisma>@prisma/orm-framework': '8.0.1' },
        developed,
        { '@prisma/orm-framework': '8.0.0-rc.25' },
        installed,
      ),
      [],
    );
  });

  it('accepts no override once the CLI depends on the installed version', () => {
    deepStrictEqual(
      cliOverrideProblems({}, developed, { '@prisma/orm-framework': '8.0.1' }, installed),
      [],
    );
  });

  it('refuses an override that differs from the installed version', () => {
    deepStrictEqual(
      cliOverrideProblems(
        { 'prisma>@prisma/orm-framework': '8.0.0-rc.25' },
        developed,
        { '@prisma/orm-framework': '8.0.0-rc.25' },
        installed,
      ).length,
      1,
    );
  });

  it('refuses a leftover override, with ranges as development versions', () => {
    deepStrictEqual(
      cliOverrideProblems(
        { 'prisma>@prisma/orm-framework': '8.0.1' },
        developed,
        { '@prisma/orm-framework': '8.0.1' },
        installed,
      ).length,
      1,
    );
  });

  it('refuses a missing override the CLI needs', () => {
    deepStrictEqual(
      cliOverrideProblems({}, developed, { '@prisma/orm-framework': '8.0.0-rc.25' }, installed)
        .length,
      1,
    );
  });

  it('refuses an override of a package that is not a peer', () => {
    deepStrictEqual(
      cliOverrideProblems({ 'prisma>@prisma/orm-postgres': '8.0.1' }, developed, {}, installed)
        .length,
      1,
    );
  });

  it('refuses any other override that changes an ORM package', () => {
    deepStrictEqual(
      cliOverrideProblems(
        { '@prisma/orm-framework': '8.0.1', 'prisma@8.0.0>@prisma/orm-framework': '8.0.1' },
        developed,
        {},
        installed,
      ).length,
      2,
    );
  });

  it("accepts an override of an ORM package of the CLI's own dependency, at the installed version", () => {
    deepStrictEqual(
      cliOverrideProblems(
        { '@prisma/composer-prisma-cloud>@prisma/orm-framework': '8.0.1' },
        developed,
        { '@prisma/composer-prisma-cloud': '0.41.2' },
        installed,
      ),
      [],
    );
  });

  it('refuses such an override for a package the CLI does not depend on, or at another version', () => {
    deepStrictEqual(
      cliOverrideProblems(
        {
          'other>@prisma/orm-framework': '8.0.1',
          '@prisma/composer-prisma-cloud>@prisma/orm-framework': '8.0.0',
        },
        developed,
        { '@prisma/composer-prisma-cloud': '0.41.2' },
        installed,
      ).length,
      2,
    );
  });

  it('ignores overrides of other packages', () => {
    deepStrictEqual(
      cliOverrideProblems({ 'esbuild@<0.25': '0.25.0' }, developed, {}, installed),
      [],
    );
  });
});

describe('installSettingProblems', () => {
  it('refuses patches of ORM packages and of the CLI, and an .npmrc registry', () => {
    deepStrictEqual(
      installSettingProblems({
        workspace: {
          patchedDependencies: {
            '@prisma/orm-framework@8.0.1': 'patches/a.patch',
            'arktype@2.2.10': 'patches/b.patch',
          },
        },
        manifests: [],
        pnpmfileExists: false,
        npmrc:
          'fetch-retries=5\n@prisma:registry=https://example.test/\nregistry=https://example.test/\n',
        lockfile: { patchedDependencies: { 'prisma@8.0.1': { path: 'patches/c.patch' } } },
      }).length,
      4,
    );
  });

  it('refuses ORM package extensions, install settings in a manifest, and a pnpmfile', () => {
    deepStrictEqual(
      installSettingProblems({
        workspace: { packageExtensions: { prisma: { dependencies: { '@prisma/orm-x': '1' } } } },
        manifests: [{ directory: '.', manifest: { pnpm: { overrides: {} } } }],
        pnpmfileExists: true,
      }).length,
      3,
    );
  });
});

describe('lockfileProblems', () => {
  const registry = { resolution: { integrity: 'sha512-x' } };

  it('accepts one registry version of each ORM package', () => {
    deepStrictEqual(
      lockfileProblems(
        {
          packages: {
            [`@prisma/orm-framework@${VERSION}`]: registry,
            'arktype@2.2.10': registry,
          },
        },
        SELF,
      ),
      [],
    );
  });

  it('refuses two versions, and one that does not come from the registry', () => {
    deepStrictEqual(
      lockfileProblems(
        {
          packages: {
            [`@prisma/orm-framework@${VERSION}`]: registry,
            '@prisma/orm-framework@8.0.0-rc.25': registry,
            '@prisma/orm-toolchain@file:../toolchain.tgz': {
              resolution: { integrity: 'sha512-y', tarball: 'file:../toolchain.tgz' },
            },
          },
        },
        SELF,
      ).length,
      2,
    );
  });
});
