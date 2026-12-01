import { deepStrictEqual, match } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ormSpecOf, releaseBehind } from './check-release-current.mjs';

const exactly = (spec, version) => spec === version;

describe('ormSpecOf', () => {
  it('reads the framework peer', () => {
    deepStrictEqual(
      ormSpecOf({ peerDependencies: { '@prisma/orm-framework': '8.0.0-rc.26' } }),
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

describe('releaseBehind', () => {
  it('passes when the published version accepts the newest ORM release', () => {
    deepStrictEqual(
      releaseBehind({
        name: 'pkg',
        published: { version: '8.0.1-ea.0', ormSpec: '8.0.0-rc.26' },
        ormLatest: '8.0.0-rc.26',
        accepts: exactly,
      }),
      undefined,
    );
  });

  it('fails when the newest ORM release candidate is newer than the one the published version pins', () => {
    match(
      releaseBehind({
        name: 'pkg',
        published: { version: '8.0.1-ea.0', ormSpec: '8.0.0-rc.26' },
        ormLatest: '8.0.0-rc.27',
        accepts: exactly,
      }),
      /pkg@8\.0\.1-ea\.0 .*8\.0\.0-rc\.26.*8\.0\.0-rc\.27/,
    );
  });

  it('passes when a range accepts the newest release', () => {
    deepStrictEqual(
      releaseBehind({
        name: 'pkg',
        published: { version: '8.0.1-ea.1', ormSpec: '^8.0.1' },
        ormLatest: '8.0.2',
        accepts: () => true,
      }),
      undefined,
    );
  });

  it('fails when no version is published', () => {
    match(
      releaseBehind({
        name: 'pkg',
        published: undefined,
        ormLatest: '8.0.0-rc.27',
        accepts: exactly,
      }),
      /pkg has no version under latest/,
    );
  });

  it('fails when the published version names no framework', () => {
    match(
      releaseBehind({
        name: 'pkg',
        published: { version: '0.17.0', ormSpec: undefined },
        ormLatest: '8.0.0-rc.27',
        accepts: exactly,
      }),
      /pkg@0\.17\.0 names no @prisma\/orm-framework/,
    );
  });
});
