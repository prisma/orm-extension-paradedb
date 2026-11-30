import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pinCheckScript } from './check-upgrade-flow-pins.mjs';

describe('pinCheckScript', () => {
  it("reads the one-line check under the flow's pin step", () => {
    deepStrictEqual(
      pinCheckScript(
        "1. x\n\n3. **Check pins.** text\n\n   ```bash\n   node -e 'console.log(1)' <to>\n   ```\n",
      ),
      'console.log(1)',
    );
  });

  it('reads the check when it also takes the packages with versions of their own', () => {
    deepStrictEqual(
      pinCheckScript(
        "3. **Check pins.** text\n\n   ```bash\n   node -e 'console.log(1)' <to> [<package with versions of its own> ...]\n   ```\n",
      ),
      'console.log(1)',
    );
  });

  it('is null when the step or the check is gone', () => {
    deepStrictEqual(
      [pinCheckScript('no step'), pinCheckScript('**Check pins.** but no block')],
      [null, null],
    );
  });
});
