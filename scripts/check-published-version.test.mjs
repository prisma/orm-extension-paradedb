import { deepStrictEqual, match } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ormSpecOf, readRegistry, releaseDue } from './check-published-version.mjs';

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
    accepted: (spec) => [spec],
    ...overrides,
  });

  it('is not due when the published version accepts the toolchain the CLI is built on', () => {
    deepStrictEqual(releaseDue(state({})).due, false);
  });

  it('is due when the CLI is built on a newer release candidate', () => {
    const result = releaseDue(state({ ormLatest: '8.0.0-rc.27', cliToolchain: '8.0.0-rc.27' }));
    deepStrictEqual(result.due, true);
    match(result.reason, /pkg@8\.0\.0-rc\.26 .*8\.0\.0-rc\.27/);
  });

  it('is due for the CLI toolchain when the ORM is already further ahead', () => {
    const result = releaseDue(state({ ormLatest: '8.0.0-rc.28', cliToolchain: '8.0.0-rc.27' }));
    deepStrictEqual(result.due, true);
    match(result.reason, /Move onto 8\.0\.0-rc\.27/);
  });

  it('is not due while the CLI is built on an older release than the published one', () => {
    const result = releaseDue(state({ ormLatest: '8.0.0-rc.27', cliToolchain: '8.0.0-rc.25' }));
    deepStrictEqual(result.due, false);
    match(result.reason, /built on 8\.0\.0-rc\.25/);
  });

  it('is not due when a range accepts the CLI toolchain', () => {
    deepStrictEqual(
      releaseDue(
        state({
          published: { version: '8.0.1-ea.0', ormSpec: '^8.0.1' },
          ormLatest: '8.0.2',
          cliToolchain: '8.0.2',
          accepted: () => ['8.0.1', '8.0.2'],
        }),
      ).due,
      false,
    );
  });

  it('fails when the CLI names no plain toolchain version', () => {
    for (const cliToolchain of [undefined, '^8.0.1']) {
      const result = releaseDue(state({ cliToolchain }));
      deepStrictEqual(result.due, true);
      match(result.reason, /cannot tell which release the prisma CLI is built on/);
    }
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
    const { accepted, ...read } = readRegistry(view, 'pkg');
    deepStrictEqual(read, {
      name: 'pkg',
      published: { version: '8.0.0-rc.25', ormSpec: '8.0.0-rc.25' },
      ormLatest: '8.0.0-rc.26',
      cliToolchain: '8.0.0-rc.26',
    });
    deepStrictEqual(
      [accepted('8.0.0-rc.25'), accepted('^8.0.1'), accepted('^9.0.0')],
      [['8.0.0-rc.25'], ['8.0.1', '8.0.2'], []],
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
