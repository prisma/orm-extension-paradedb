import { deepStrictEqual, throws } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  changelogSection,
  distTagFor,
  githubRelease,
  isUnreleasedVersion,
  levelOf,
  planRelease,
  releasesVersion,
  UNRELEASED_VERSION,
  versionChanged,
  wasEverGa,
} from './release.mjs';

const TODAY = ['0.16.0', '0.17.0', '8.0.0-rc.25', '8.0.0-rc.25-dev.29'];

describe('levelOf', () => {
  it('reads each level from the version', () => {
    deepStrictEqual(['8.0.1', '8.0.1-ea.0', '8.1.0-preview.2', '8.2.0-rc.1'].map(levelOf), [
      'ga',
      'ea',
      'preview',
      'rc',
    ]);
  });

  it('refuses the unreleased version, a development build and an unknown suffix', () => {
    throws(() => levelOf(UNRELEASED_VERSION), /never released/);
    throws(() => levelOf('8.0.1-dev.4'), /no level/);
    throws(() => levelOf('8.0.1-rc.1.dev'), /no level/);
    throws(() => levelOf('8.0.1-beta.1'), /no level/);
    throws(() => levelOf('8.0.1-ea'), /no level/);
  });
});

describe('wasEverGa', () => {
  it('does not count 0.x versions or pre-releases', () => {
    deepStrictEqual(wasEverGa(TODAY), false);
  });

  it('counts a plain version from 1.0.0', () => {
    deepStrictEqual(wasEverGa([...TODAY, '8.0.1']), true);
  });
});

describe('distTagFor', () => {
  it('gives latest to a version below GA while the package has never been GA', () => {
    deepStrictEqual(distTagFor('8.0.1-ea.0', TODAY), 'latest');
  });

  it('gives the level tag to a version below GA in a later major once the package has been GA', () => {
    deepStrictEqual(distTagFor('9.0.0-ea.0', [...TODAY, '8.0.1']), 'ea');
    deepStrictEqual(distTagFor('9.0.0-rc.0', [...TODAY, '8.0.1', '8.3.0']), 'rc');
  });

  it('refuses a version below GA in a major that already has a GA version', () => {
    throws(() => distTagFor('8.1.0-ea.0', [...TODAY, '8.0.1']), /never goes back below GA/);
  });

  it('gives latest to a GA version', () => {
    deepStrictEqual(distTagFor('8.1.0', [...TODAY, '8.0.1']), 'latest');
  });
});

describe('versionChanged', () => {
  it('compares the versions before and after the push', () => {
    deepStrictEqual(
      [versionChanged('8.0.1-ea.0', '8.0.1-ea.0'), versionChanged('8.0.1-ea.0', '8.0.1-ea.1')],
      [false, true],
    );
  });

  it('counts an unreadable earlier version as a change', () => {
    deepStrictEqual(versionChanged(null, '8.0.1-ea.0'), true);
  });
});

describe('isUnreleasedVersion', () => {
  it('recognises only the exact unreleased version', () => {
    deepStrictEqual(
      ['0.0.0-unreleased', '0.0.0-unreleased.1', '8.0.1-dev.0', '8.0.1-ea.0'].map(
        isUnreleasedVersion,
      ),
      [true, false, false, false],
    );
  });
});

describe('releasesVersion', () => {
  it('releases a changed version', () => {
    deepStrictEqual(releasesVersion(UNRELEASED_VERSION, '8.0.1-ea.0'), true);
  });

  it('never releases the unreleased version, even when the version changed', () => {
    deepStrictEqual(releasesVersion('8.0.1-ea.0', UNRELEASED_VERSION), false);
  });

  it('does not release an unchanged version', () => {
    deepStrictEqual(releasesVersion(UNRELEASED_VERSION, UNRELEASED_VERSION), false);
  });
});

describe('changelogSection', () => {
  const changelog = [
    '# Changelog',
    '',
    '## Unreleased',
    '',
    '- next',
    '',
    '## 8.0.1-ea.1',
    '',
    '- a fix',
    '',
    '## 8.0.1-ea.0 (2026-12-01)',
    '',
    '- first',
    '- second',
    '',
  ].join('\n');

  it('returns the section body without its heading', () => {
    deepStrictEqual(changelogSection(changelog, '8.0.1-ea.0'), '- first\n- second');
    deepStrictEqual(changelogSection(changelog, '8.0.1-ea.1'), '- a fix');
  });

  it('matches the version exactly, not as a prefix or a pattern', () => {
    deepStrictEqual(changelogSection(changelog, '8.0.1-ea'), null);
    deepStrictEqual(
      changelogSection(changelog.replace('8.0.1-ea.1', '8x0x1-ea.1'), '8.0.1-ea.1'),
      null,
    );
  });

  it('returns null for a missing or empty section', () => {
    deepStrictEqual(changelogSection(changelog, '8.0.2'), null);
    deepStrictEqual(changelogSection('## 8.0.2\n\n## 8.0.1\n- x\n', '8.0.2'), null);
  });
});

describe('planRelease', () => {
  const base = {
    version: '8.0.1-ea.0',
    versionBefore: UNRELEASED_VERSION,
    registry: () => TODAY,
    ref: 'refs/heads/main',
  };
  const unreachableRegistry = () => {
    throw new Error('the registry is unreachable');
  };
  const noRelease = (version, dryRun) => ({
    version,
    tag: '',
    prerelease: false,
    release: false,
    dryRun,
  });

  it('releases a push to main that changes the version, including the first release', () => {
    deepStrictEqual(planRelease({ ...base, eventName: 'push', dryRunInput: '' }), {
      version: '8.0.1-ea.0',
      tag: 'latest',
      prerelease: true,
      release: true,
      dryRun: false,
    });
  });

  it('releases a version whose earlier version cannot be read', () => {
    deepStrictEqual(
      planRelease({ ...base, eventName: 'push', versionBefore: null, dryRunInput: '' }).release,
      true,
    );
  });

  it('neither releases nor reads the registry for a push that releases nothing', () => {
    const push = { ...base, eventName: 'push', dryRunInput: '', registry: unreachableRegistry };
    deepStrictEqual(
      [
        planRelease({ ...push, versionBefore: '8.0.1-ea.0' }),
        planRelease({ ...push, version: UNRELEASED_VERSION, versionBefore: UNRELEASED_VERSION }),
        planRelease({ ...push, version: UNRELEASED_VERSION, versionBefore: '8.0.1-ea.0' }),
        planRelease({ ...push, version: UNRELEASED_VERSION, versionBefore: null }),
      ],
      [
        noRelease('8.0.1-ea.0', false),
        noRelease(UNRELEASED_VERSION, false),
        noRelease(UNRELEASED_VERSION, false),
        noRelease(UNRELEASED_VERSION, false),
      ],
    );
  });

  it('plans a pull request as the dry run of the push its merge would cause', () => {
    const pullRequest = { ...base, eventName: 'pull_request', ref: 'refs/pull/7/merge' };
    deepStrictEqual(planRelease({ ...pullRequest, dryRunInput: '' }), {
      version: '8.0.1-ea.0',
      tag: 'latest',
      prerelease: true,
      release: true,
      dryRun: true,
    });
    deepStrictEqual(
      planRelease({
        ...pullRequest,
        version: UNRELEASED_VERSION,
        dryRunInput: '',
        registry: unreachableRegistry,
      }),
      noRelease(UNRELEASED_VERSION, true),
    );
  });

  it('never plans a pull request as a real publish, whatever its input and ref', () => {
    deepStrictEqual(
      planRelease({
        ...base,
        eventName: 'pull_request',
        dryRunInput: 'false',
        ref: 'refs/heads/main',
      }).dryRun,
      true,
    );
  });

  it('refuses a changed version that is not releasable, before reading the registry', () => {
    const push = { ...base, eventName: 'push', dryRunInput: '', registry: unreachableRegistry };
    throws(() => planRelease({ ...push, version: '8.0.1-rc.1.dev' }), /no level/);
    throws(() => planRelease({ ...push, version: '8.0.1-dev.4' }), /no level/);
    throws(() => planRelease({ ...push, version: 'not-a-version' }), /not a version/);
  });

  it('refuses a release the dist-tag rules forbid', () => {
    throws(
      () =>
        planRelease({
          ...base,
          eventName: 'push',
          version: '8.1.0-ea.0',
          versionBefore: '8.0.1',
          registry: () => [...TODAY, '8.0.1'],
          dryRunInput: '',
        }),
      /never goes back below GA/,
    );
  });

  it('treats a dispatch as a dry run unless dry-run is false', () => {
    const dispatch = { ...base, eventName: 'workflow_dispatch', ref: 'refs/heads/topic' };
    deepStrictEqual(planRelease({ ...dispatch, dryRunInput: 'true' }).dryRun, true);
    deepStrictEqual(planRelease({ ...dispatch, dryRunInput: '' }).dryRun, true);
    deepStrictEqual(planRelease({ ...dispatch, dryRunInput: 'true' }).release, true);
  });

  it('refuses a real publish outside main', () => {
    throws(
      () =>
        planRelease({
          ...base,
          eventName: 'workflow_dispatch',
          dryRunInput: 'false',
          ref: 'refs/heads/topic',
        }),
      /only from main/,
    );
  });

  it('refuses a dispatch of the unreleased version', () => {
    throws(
      () =>
        planRelease({
          ...base,
          eventName: 'workflow_dispatch',
          version: UNRELEASED_VERSION,
          dryRunInput: 'true',
        }),
      /never released/,
    );
  });

  it('releases a dispatch from main with dry-run off, which retries a publish that failed', () => {
    deepStrictEqual(
      planRelease({
        ...base,
        eventName: 'workflow_dispatch',
        versionBefore: '8.0.1-ea.0',
        dryRunInput: 'false',
      }),
      { version: '8.0.1-ea.0', tag: 'latest', prerelease: true, release: true, dryRun: false },
    );
  });
});

describe('githubRelease', () => {
  const release = { version: '8.0.1-ea.0', sha: 'abc', notesFile: 'notes.md', prerelease: true };

  function recordingGh(viewStatus) {
    const calls = [];
    const gh = (args) => {
      calls.push(args);
      return args[1] === 'view' ? viewStatus : 0;
    };
    return { calls, gh };
  }

  it('creates the release, and with it the tag, at the commit when there is none', () => {
    const { calls, gh } = recordingGh(1);
    deepStrictEqual(githubRelease(gh, release), 0);
    deepStrictEqual(calls, [
      ['release', 'view', 'v8.0.1-ea.0'],
      [
        'release',
        'create',
        'v8.0.1-ea.0',
        '--target',
        'abc',
        '--title',
        'v8.0.1-ea.0',
        '--notes-file',
        'notes.md',
        '--prerelease=true',
      ],
    ]);
  });

  it('updates the title, notes and pre-release flag of a release that exists', () => {
    const { calls, gh } = recordingGh(0);
    githubRelease(gh, { ...release, prerelease: false });
    deepStrictEqual(calls[1], [
      'release',
      'edit',
      'v8.0.1-ea.0',
      '--title',
      'v8.0.1-ea.0',
      '--notes-file',
      'notes.md',
      '--prerelease=false',
    ]);
  });

  it('returns the failing status of gh', () => {
    deepStrictEqual(
      githubRelease((args) => (args[1] === 'view' ? 1 : 4), release),
      4,
    );
  });
});
