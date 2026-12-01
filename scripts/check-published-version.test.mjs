import { deepStrictEqual, match } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ormSpecOf, readRegistry, releaseDue } from './check-published-version.mjs';

const exactly = (spec, version) => spec === version;

describe('ormSpecOf', () => {
  it('reads the framework peer', () => {
    deepStrictEqual(
      ormSpecOf({ peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' } }),
      '8.0.0-rc.26',
    );
  });

  it('prefers the peer to a dependency', () => {
    deepStrictEqual(
      ormSpecOf({
        peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' },
        dependencies: { '@prisma/orm-framework': '8.0.0-rc.25' },
      }),
      '8.0.0-rc.26',
    );
  });

  it('reads the framework dependency of a version published from the ORM repository', () => {
    deepStrictEqual(
      ormSpecOf({ dependencies: { '@prisma/orm-framework': '8.0.0-rc.25' } }),
      '8.0.0-rc.25',
    );
  });

  it('is undefined for a manifest that names no framework', () => {
    deepStrictEqual(ormSpecOf({}), undefined);
  });
});

describe('releaseDue', () => {
  const state = (overrides) => ({
    name: 'pkg',
    published: { version: '8.0.0-rc.26', ormSpec: '8.0.0-rc.26' },
    ormLatest: '8.0.0-rc.26',
    cliToolchain: '8.0.0-rc.26',
    accepts: exactly,
    ...overrides,
  });

  it('is not due when the published version accepts the newest ORM release', () => {
    deepStrictEqual(releaseDue(state({})), {
      due: false,
      reason: 'pkg@8.0.0-rc.26 accepts @prisma/orm-framework@8.0.0-rc.26',
    });
  });

  it('is due when a newer release candidate has a CLI built on it', () => {
    const result = releaseDue(state({ ormLatest: '8.0.0-rc.27', cliToolchain: '8.0.0-rc.27' }));
    deepStrictEqual(result.due, true);
    match(
      result.reason,
      /pkg@8\.0\.0-rc\.26 requires @prisma\/orm-framework@8\.0\.0-rc\.26.*8\.0\.0-rc\.27/,
    );
  });

  it('is not due while the CLI is built on an older release', () => {
    const result = releaseDue(state({ ormLatest: '8.0.0-rc.27', cliToolchain: '8.0.0-rc.26' }));
    deepStrictEqual(result.due, false);
    match(result.reason, /prisma CLI under latest is built on 8\.0\.0-rc\.26/);
  });

  it('is not due when a range accepts the newest release', () => {
    deepStrictEqual(
      releaseDue(
        state({
          published: { version: '8.0.1-ea.0', ormSpec: '^8.0.1' },
          ormLatest: '8.0.2',
          cliToolchain: '8.0.2',
          accepts: () => true,
        }),
      ).due,
      false,
    );
  });

  it('is due when nothing is published', () => {
    const result = releaseDue(state({ published: undefined }));
    deepStrictEqual(result.due, true);
    match(result.reason, /pkg has no version under latest/);
  });

  it('is due when the published version names no framework', () => {
    const result = releaseDue(state({ published: { version: '0.17.0', ormSpec: undefined } }));
    deepStrictEqual(result.due, true);
    match(result.reason, /pkg@0\.17\.0 names no @prisma\/orm-framework/);
  });
});

describe('readRegistry', () => {
  const registry = {
    'pkg@latest version': '8.0.0-rc.25',
    'pkg@8.0.0-rc.25 peerDependencies': undefined,
    'pkg@8.0.0-rc.25 dependencies': { '@prisma/orm-framework': '8.0.0-rc.25' },
    '@prisma/orm-framework@latest version': '8.0.0-rc.26',
    'prisma@latest dependencies': { '@prisma/orm-toolchain': '8.0.0-rc.26' },
    '@prisma/orm-framework@8.0.0-rc.25 version': '8.0.0-rc.25',
    '@prisma/orm-framework@^8.0.1 version': ['8.0.1', '8.0.2'],
  };
  const view = (specifier, field) => registry[`${specifier} ${field}`];

  it('reads the published version, the newest ORM release and the CLI toolchain under latest', () => {
    const { accepts, ...read } = readRegistry(view, 'pkg');
    deepStrictEqual(read, {
      name: 'pkg',
      published: { version: '8.0.0-rc.25', ormSpec: '8.0.0-rc.25' },
      ormLatest: '8.0.0-rc.26',
      cliToolchain: '8.0.0-rc.26',
    });
    deepStrictEqual(
      [
        accepts('8.0.0-rc.25', '8.0.0-rc.26'),
        accepts('8.0.0-rc.25', '8.0.0-rc.25'),
        accepts('^8.0.1', '8.0.2'),
      ],
      [false, true, true],
    );
  });

  it('reads no published version when the package has none under latest', () => {
    const { published } = readRegistry(
      (specifier, field) => (specifier === 'pkg@latest' ? undefined : view(specifier, field)),
      'pkg',
    );
    deepStrictEqual(published, undefined);
  });
});
