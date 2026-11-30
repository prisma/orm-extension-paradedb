import { describe, expect, it } from 'vitest';
import { paradedbPackMeta } from '../src/core/descriptor-meta';
import { paradedbIndexTypes } from '../src/types/index-types';

function validateBm25Options(value: unknown) {
  const entry = paradedbIndexTypes.entries[0];
  if (!entry) throw new Error('expected bm25 entry');
  const result = entry.options['~standard'].validate(value);
  if (result instanceof Promise) throw new Error('expected a synchronous validator');
  return result.issues;
}

describe('ParadeDB extension', () => {
  describe('paradedbPackMeta', () => {
    it('declares no capabilities, because nothing reads one', () => {
      expect(paradedbPackMeta).not.toHaveProperty('capabilities');
    });
  });

  describe('paradedbIndexTypes', () => {
    it('declares a single bm25 entry', () => {
      expect(paradedbIndexTypes.entries.map((e) => e.type)).toEqual(['bm25']);
    });

    it('validates bm25 options with a key_field string', () => {
      expect(validateBm25Options({ key_field: 'id' })).toBeUndefined();
    });

    it('rejects bm25 options without key_field', () => {
      expect(validateBm25Options({})).not.toHaveLength(0);
    });

    it('rejects bm25 options with extra unknown keys', () => {
      expect(validateBm25Options({ key_field: 'id', extra: 'nope' })).not.toHaveLength(0);
    });

    it('rejects bm25 options where key_field is not a string', () => {
      expect(validateBm25Options({ key_field: 42 })).not.toHaveLength(0);
    });
  });
});
