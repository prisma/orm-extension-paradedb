import { deepStrictEqual, ok } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { failureReport, issueAction, RUNS, reportFailure } from './report-compat-failure.mjs';

const RUN = {
  runUrl: 'https://github.com/o/r/actions/runs/1',
  ormVersions: '@prisma/orm-framework@8.0.1-dev.4',
};

function fakeGh(openIssues) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    if (args[1] === 'list') return JSON.stringify(openIssues);
    if (args[1] === 'create' && args[0] === 'issue') return 'https://github.com/o/r/issues/9';
    return '';
  };
  return { calls, gh };
}

describe('issueAction', () => {
  it('opens an issue when none is open', () => {
    deepStrictEqual(issueAction([]), { kind: 'create' });
  });

  it('comments on the oldest open issue', () => {
    deepStrictEqual(issueAction([{ number: 12 }, { number: 7 }, { number: 9 }]), {
      kind: 'comment',
      number: 7,
    });
  });
});

describe('failureReport', () => {
  it('links the run and lists each installed version', () => {
    const report = failureReport(RUNS.dev, {
      runUrl: RUN.runUrl,
      ormVersions: '@prisma/orm-framework@8.0.1-dev.4 @prisma/orm-toolchain@8.0.1-dev.4',
    });
    ok(report.includes(RUN.runUrl));
    ok(
      report.includes(
        '- `@prisma/orm-framework@8.0.1-dev.4`\n- `@prisma/orm-toolchain@8.0.1-dev.4`',
      ),
    );
  });

  it('says when the versions were not resolved', () => {
    ok(failureReport(RUNS.dev, { runUrl: 'u', ormVersions: '' }).includes('(not resolved)'));
  });
});

describe('reportFailure', () => {
  const body = failureReport(RUNS.dev, RUN);

  it('ensures the label, finds no open issue, and opens one', () => {
    const { calls, gh } = fakeGh([]);
    deepStrictEqual(reportFailure(gh, RUNS.dev, RUN), 'https://github.com/o/r/issues/9');
    deepStrictEqual(calls, [
      [
        'label',
        'create',
        'compat-dev',
        '--force',
        '--color',
        'B60205',
        '--description',
        RUNS.dev.description,
      ],
      ['issue', 'list', '--label', 'compat-dev', '--state', 'open', '--json', 'number'],
      ['issue', 'create', '--title', RUNS.dev.title, '--label', 'compat-dev', '--body', body],
    ]);
  });

  it('comments on the oldest open issue with the run label', () => {
    const { calls, gh } = fakeGh([{ number: 5 }, { number: 3 }]);
    deepStrictEqual(reportFailure(gh, RUNS.dev, RUN), 'Commented on issue #3');
    deepStrictEqual(calls[2], ['issue', 'comment', '3', '--body', body]);
  });

  it('keeps the application run in its own label', () => {
    const { calls, gh } = fakeGh([]);
    reportFailure(gh, RUNS.application, RUN);
    deepStrictEqual(calls[1][3], 'compat-application');
  });

  it('keeps the published check in its own label, and heads its versions as compared', () => {
    const { calls, gh } = fakeGh([]);
    reportFailure(gh, RUNS.published, RUN);
    deepStrictEqual(calls[1][3], 'compat-published');
    deepStrictEqual(failureReport(RUNS.published, RUN).includes('It compared:'), true);
  });
});
