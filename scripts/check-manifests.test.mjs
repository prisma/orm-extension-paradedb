import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cliOverrideProblems,
  ormVersionProblems,
  parseOverrides,
  privatePackageProblems,
  publishedPackageProblems,
} from './check-manifests.mjs';

const VERSION = '8.0.0-rc.25-dev.25';
const DIRECTORY = 'packages/orm-extension-paradedb';

const published = {
  name: '@prisma/orm-extension-paradedb',
  license: 'Apache-2.0',
  keywords: ['prisma-orm-extension'],
  repository: {
    type: 'git',
    url: 'https://github.com/prisma/orm-extension-paradedb.git',
    directory: DIRECTORY,
  },
  devDependencies: { '@prisma/orm-framework': VERSION },
  peerDependencies: { '@prisma/orm-framework': VERSION, typescript: '>=5.9' },
  peerDependenciesMeta: { typescript: { optional: true } },
};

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
  it('accepts the version the published package develops against', () => {
    deepStrictEqual(
      ormVersionProblems(
        { dependencies: { '@prisma/orm-framework': VERSION } },
        { '@prisma/orm-framework': VERSION },
      ),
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
        { '@prisma/orm-framework': VERSION },
      ).length,
      2,
    );
  });

  it("ignores this repository's own package", () => {
    deepStrictEqual(
      ormVersionProblems(
        { dependencies: { '@prisma/orm-extension-paradedb': 'workspace:*' } },
        { '@prisma/orm-framework': VERSION },
      ),
      [],
    );
  });
});

describe('publishedPackageProblems', () => {
  it('accepts a manifest that follows every rule', () => {
    deepStrictEqual(publishedPackageProblems(published, DIRECTORY), []);
  });

  it('refuses a missing license, repository, keyword and TypeScript peer', () => {
    deepStrictEqual(
      publishedPackageProblems(
        {
          ...published,
          license: undefined,
          keywords: [],
          repository: { ...published.repository, directory: 'elsewhere' },
          peerDependencies: { '@prisma/orm-framework': VERSION },
        },
        DIRECTORY,
      ).length,
      4,
    );
  });

  it('refuses a peer that differs from its development dependency', () => {
    deepStrictEqual(
      publishedPackageProblems(
        { ...published, devDependencies: { '@prisma/orm-framework': '8.0.0-rc.24' } },
        DIRECTORY,
      ).length,
      1,
    );
  });

  it('refuses a range of 8.0 prereleases', () => {
    const range = `^${VERSION}`;
    deepStrictEqual(
      publishedPackageProblems(
        {
          ...published,
          devDependencies: { '@prisma/orm-framework': range },
          peerDependencies: { ...published.peerDependencies, '@prisma/orm-framework': range },
        },
        DIRECTORY,
      ).length,
      1,
    );
  });

  it('accepts a range once release 8.0 is out', () => {
    deepStrictEqual(
      publishedPackageProblems(
        {
          ...published,
          devDependencies: { '@prisma/orm-framework': '^8.0.1' },
          peerDependencies: { ...published.peerDependencies, '@prisma/orm-framework': '^8.0.1' },
        },
        DIRECTORY,
      ),
      [],
    );
  });
});

describe('parseOverrides', () => {
  it('reads the overrides block, quoted or not, and stops at the next key', () => {
    deepStrictEqual(
      parseOverrides(
        `catalog:\n  a: 1\n\noverrides:\n  prisma>@prisma/orm-framework: ${VERSION}\n  'prisma>@prisma/orm-toolchain': '${VERSION}'\n\nother: true\n`,
      ),
      { 'prisma>@prisma/orm-framework': VERSION, 'prisma>@prisma/orm-toolchain': VERSION },
    );
  });

  it('is empty without an overrides block', () => {
    deepStrictEqual(parseOverrides('packages:\n  - packages/*\n'), {});
  });
});

describe('cliOverrideProblems', () => {
  const peers = { '@prisma/orm-framework': VERSION };

  it('accepts an override equal to the peer that the CLI still needs', () => {
    deepStrictEqual(
      cliOverrideProblems({ 'prisma>@prisma/orm-framework': VERSION }, peers, {
        '@prisma/orm-framework': '8.0.0-rc.25',
      }),
      [],
    );
  });

  it('refuses an override that differs from the peer', () => {
    deepStrictEqual(
      cliOverrideProblems({ 'prisma>@prisma/orm-framework': '8.0.0-rc.25' }, peers, {
        '@prisma/orm-framework': '8.0.0-rc.25',
      }).length,
      1,
    );
  });

  it('refuses an override the CLI no longer needs', () => {
    deepStrictEqual(
      cliOverrideProblems({ 'prisma>@prisma/orm-framework': VERSION }, peers, {
        '@prisma/orm-framework': VERSION,
      }).length,
      1,
    );
  });

  it('refuses an override of a package that is not a peer', () => {
    deepStrictEqual(
      cliOverrideProblems({ 'prisma>@prisma/orm-postgres': VERSION }, peers, {}).length,
      1,
    );
  });

  it('ignores overrides that are not for the CLI', () => {
    deepStrictEqual(cliOverrideProblems({ 'esbuild@<0.25': '0.25.0' }, peers, {}), []);
  });
});
