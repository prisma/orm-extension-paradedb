import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  annotated,
  importedPackages,
  missingExportTargets,
  packageNameOf,
  protocolLeaks,
  publishProblems,
  undeclaredImports,
  versionProblems,
} from './check-packed-package.mjs';

describe('protocolLeaks', () => {
  it('finds workspace and catalog specifiers in every dependency field', () => {
    deepStrictEqual(
      protocolLeaks({
        dependencies: { a: 'catalog:', b: '1.0.0' },
        devDependencies: { c: 'workspace:*' },
      }).length,
      2,
    );
  });
});

describe('missingExportTargets', () => {
  it('names an export target the tarball lacks', () => {
    deepStrictEqual(
      missingExportTargets(
        { exports: { './a': './dist/a.mjs', './b': { import: './dist/b.mjs' } } },
        ['dist/a.mjs'],
      ),
      ['exports names dist/b.mjs, which the tarball does not contain'],
    );
  });
});

describe('packageNameOf', () => {
  it('reads scoped and bare names, and ignores paths, private imports and builtins', () => {
    deepStrictEqual(
      ['@prisma/orm-framework/utils/casts', 'arktype', './x', '#y', 'node:fs', 'fs'].map(
        packageNameOf,
      ),
      ['@prisma/orm-framework', 'arktype', null, null, null, null],
    );
  });
});

describe('importedPackages', () => {
  it('reads imports, re-exports, import types and dynamic imports, not prose', () => {
    deepStrictEqual(
      importedPackages(
        "// see 'nope'\nimport a from 'a';\nexport * from 'b/sub';\ntype C = import('c').C;\nawait import('d');",
      ),
      ['a', 'b', 'c', 'd'],
    );
  });
});

describe('undeclaredImports', () => {
  const manifest = {
    name: 'self',
    dependencies: { arktype: '2.0.0' },
    peerDependencies: { '@prisma/orm-framework': '8.0.0' },
    devDependencies: { pg: '8.0.0' },
  };

  it('accepts dependencies, peers and the package itself', () => {
    deepStrictEqual(
      undeclaredImports({
        manifest,
        files: new Map([
          ['dist/a.mjs', "import 'arktype'; import '@prisma/orm-framework/x'; import 'self/y';"],
        ]),
        shipsOwnTypes: () => true,
      }),
      [],
    );
  });

  it('refuses a development dependency, and an untyped package without its types package', () => {
    deepStrictEqual(
      undeclaredImports({
        manifest,
        files: new Map([
          ['dist/a.mjs', "import 'pg';"],
          ['dist/a.d.mts', "import 'arktype';"],
        ]),
        shipsOwnTypes: () => false,
      }).length,
      2,
    );
  });

  it('refuses a shipped declaration that imports a package the manifest does not declare', () => {
    deepStrictEqual(
      undeclaredImports({
        manifest,
        files: new Map([
          [
            'src/contract.d.ts',
            "import type { CodecTypes } from '@prisma/orm-postgres/contract-types';",
          ],
        ]),
        shipsOwnTypes: () => true,
      }),
      [
        'src/contract.d.ts imports @prisma/orm-postgres, which is not a dependency or a peer dependency',
      ],
    );
  });
});

describe('publishProblems', () => {
  it('refuses a development build of an ORM package and any prisma CLI override', () => {
    deepStrictEqual(
      publishProblems(
        {
          peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.25-dev.25' },
          dependencies: { arktype: '2.2.9' },
        },
        { 'prisma>@prisma/orm-framework': '8.0.0-rc.25-dev.25', 'esbuild@<0.25': '0.25.0' },
      ).length,
      2,
    );
  });

  it("refuses an override of an ORM package of the CLI's own dependency", () => {
    deepStrictEqual(
      publishProblems(
        { peerDependencies: { '@prisma/orm-framework': '^8.0.1' } },
        { '@prisma/composer-prisma-cloud>@prisma/orm-toolchain': '8.0.1-dev.116' },
      ).length,
      1,
    );
  });

  it('accepts released versions and no override', () => {
    deepStrictEqual(
      publishProblems({ peerDependencies: { '@prisma/orm-framework': '^8.0.1' } }, {}),
      [],
    );
  });

  it('refuses a release-candidate version that differs from the release candidate its peers name', () => {
    deepStrictEqual(
      [
        publishProblems(
          { version: '8.0.0-rc.26', peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' } },
          {},
        ),
        publishProblems(
          { version: '8.0.0-rc.27', peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' } },
          {},
        ).length,
      ],
      [[], 1],
    );
  });

  it('accepts one exact release candidate and no override', () => {
    deepStrictEqual(
      publishProblems(
        {
          peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' },
          devDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' },
        },
        {},
      ),
      [],
    );
  });
});

describe('versionProblems', () => {
  const published = ['0.16.0', '0.17.0', '8.0.0-rc.25', '8.0.0-rc.25-dev.29'];

  it('accepts a version above every published one', () => {
    deepStrictEqual(versionProblems('8.0.1-ea.0', published), []);
  });

  it('refuses a version below the highest, and one already published', () => {
    deepStrictEqual(
      [
        versionProblems('0.18.0', published).length,
        versionProblems('8.0.0-rc.25', published).length,
      ],
      [1, 1],
    );
  });

  it('accepts the next release candidate above old development builds that sort higher', () => {
    deepStrictEqual(versionProblems('8.0.0-rc.26', [...published, '8.0.0-rc.9-dev.13']), []);
  });

  it('refuses a development build that is already published', () => {
    deepStrictEqual(versionProblems('8.0.0-rc.9-dev.13', ['8.0.0-rc.9-dev.13']).length, 1);
  });
});

describe('annotated', () => {
  it('makes a problem an error annotation under GitHub Actions only', () => {
    deepStrictEqual(
      [annotated('a problem', true), annotated('a problem', false)],
      ['::error::a problem', 'a problem'],
    );
  });
});
