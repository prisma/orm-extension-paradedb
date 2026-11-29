import { deepStrictEqual, ok } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { failureReport, issueAction } from './report-compat-failure.mjs';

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
    const report = failureReport({
      runUrl: 'https://github.com/o/r/actions/runs/1',
      ormVersions: '@prisma/orm-framework@8.0.1-dev.4 @prisma/orm-toolchain@8.0.1-dev.4',
    });
    ok(report.includes('https://github.com/o/r/actions/runs/1'));
    ok(
      report.includes(
        '- `@prisma/orm-framework@8.0.1-dev.4`\n- `@prisma/orm-toolchain@8.0.1-dev.4`',
      ),
    );
  });

  it('says when the versions were not resolved', () => {
    ok(failureReport({ runUrl: 'u', ormVersions: '' }).includes('(not resolved)'));
  });
});
