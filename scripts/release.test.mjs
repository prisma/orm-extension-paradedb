import { deepStrictEqual, throws } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  changelogSection,
  distTagFor,
  githubRelease,
  isDevelopmentVersion,
  levelOf,
  planPullRequest,
  planRelease,
  releasesVersion,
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

  it('refuses a development version and an unknown suffix', () => {
    throws(() => levelOf('8.0.1-dev.4'), /development version, which is never published/);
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

describe('isDevelopmentVersion', () => {
  it('recognises the dev level, which sorts below every level that is published', () => {
    deepStrictEqual(
      ['8.0.1-dev.0', '8.0.1-ea.0', '8.0.1', '8.0.0-rc.25-dev.29'].map(isDevelopmentVersion),
      [true, false, false, false],
    );
  });
});

describe('releasesVersion', () => {
  it('releases a changed version', () => {
    deepStrictEqual(releasesVersion('8.0.1-dev.0', '8.0.1-ea.0'), true);
  });

  it('never releases a development version, even when the version changed', () => {
    deepStrictEqual(releasesVersion('8.0.1-ea.0', '8.0.1-dev.0'), false);
  });

  it('does not release an unchanged version', () => {
    deepStrictEqual(releasesVersion('8.0.1-dev.0', '8.0.1-dev.0'), false);
  });
});

describe('planPullRequest', () => {
  it('plans the release of a pull request that raises the version, with its dist-tag', () => {
    deepStrictEqual(
      planPullRequest({ version: '8.0.1-ea.0', versionBefore: '8.0.1-dev.0', registry: TODAY }),
      { version: '8.0.1-ea.0', release: true, tag: 'latest' },
    );
  });

  it('plans no release for a pull request that keeps or sets a development version', () => {
    deepStrictEqual(
      [
        planPullRequest({ version: '8.0.1-dev.0', versionBefore: '8.0.1-dev.0', registry: TODAY }),
        planPullRequest({ version: '8.0.1-dev.0', versionBefore: '8.0.1-ea.0', registry: TODAY }),
      ],
      [
        { version: '8.0.1-dev.0', release: false, tag: '' },
        { version: '8.0.1-dev.0', release: false, tag: '' },
      ],
    );
  });

  it('refuses what the publish would refuse', () => {
    throws(
      () =>
        planPullRequest({
          version: '8.1.0-ea.0',
          versionBefore: '8.0.1',
          registry: [...TODAY, '8.0.1'],
        }),
      /never goes back below GA/,
    );
    throws(
      () =>
        planPullRequest({ version: '8.0.1-beta.1', versionBefore: '8.0.1-dev.0', registry: TODAY }),
      /no level/,
    );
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
    versionBefore: '8.0.1-dev.0',
    registry: TODAY,
    ref: 'refs/heads/main',
  };

  it('releases a push to main that changes the version, including the first release', () => {
    deepStrictEqual(planRelease({ ...base, eventName: 'push', dryRunInput: '' }), {
      version: '8.0.1-ea.0',
      tag: 'latest',
      prerelease: true,
      release: true,
      dryRun: false,
    });
  });

  it('does not release a push that leaves the version alone', () => {
    deepStrictEqual(
      planRelease({ ...base, eventName: 'push', versionBefore: '8.0.1-ea.0', dryRunInput: '' })
        .release,
      false,
    );
  });

  it('neither releases nor refuses a push to main that keeps or sets a development version', () => {
    const push = { ...base, eventName: 'push', version: '8.0.1-dev.0', dryRunInput: '' };
    const plan = {
      version: '8.0.1-dev.0',
      tag: '',
      prerelease: false,
      release: false,
      dryRun: false,
    };
    deepStrictEqual(
      [
        planRelease({ ...push, versionBefore: '8.0.1-dev.0' }),
        planRelease({ ...push, versionBefore: '8.0.1-ea.0' }),
      ],
      [plan, plan],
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

  it('refuses a dispatch of a development version', () => {
    throws(
      () =>
        planRelease({
          ...base,
          eventName: 'workflow_dispatch',
          version: '8.0.1-dev.0',
          dryRunInput: 'true',
        }),
      /never published/,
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
