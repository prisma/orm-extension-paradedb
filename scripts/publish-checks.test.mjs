import { deepStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasProvenance,
  supportsTrustedPublishing,
  waitForAttestations,
} from './publish-checks.mjs';

describe('supportsTrustedPublishing', () => {
  it('accepts 11.5.1 and later, and refuses earlier', () => {
    deepStrictEqual(
      ['11.5.1', '11.6.0\n', '12.0.0', '11.5.0', '10.9.2', 'nonsense'].map(
        supportsTrustedPublishing,
      ),
      [true, true, true, false, false, false],
    );
  });
});

describe('hasProvenance', () => {
  it('accepts an SLSA provenance statement only', () => {
    deepStrictEqual(
      [
        hasProvenance({
          url: 'https://registry.npmjs.org/-/npm/v1/attestations/x',
          provenance: { predicateType: 'https://slsa.dev/provenance/v1' },
        }),
        hasProvenance({ url: 'u' }),
        hasProvenance(undefined),
      ],
      [true, false, false],
    );
  });
});

describe('waitForAttestations', () => {
  it('polls until the registry shows them', async () => {
    const answers = [undefined, undefined, { url: 'u' }];
    const slept = [];
    const result = await waitForAttestations({
      view: () => answers.shift(),
      sleep: async (ms) => slept.push(ms),
      intervalMs: 5,
    });
    deepStrictEqual([result, slept], [{ url: 'u' }, [5, 5]]);
  });

  it('gives up after the attempts run out', async () => {
    let views = 0;
    const result = await waitForAttestations({
      view: () => {
        views++;
        return undefined;
      },
      sleep: async () => {},
      attempts: 3,
    });
    deepStrictEqual([result, views], [undefined, 3]);
  });
});
