import { describe, expect, it } from 'vitest';
import paradedb from '../src/exports/control';

describe('the names applications depend on', () => {
  it("keeps the space id paradedb, which names applications' migrations/paradedb/ folder and the contract signature rows of existing databases", () => {
    expect(paradedb.id).toBe('paradedb');
    expect(paradedb.contractSpace?.contractJson.storage.namespaces).toHaveProperty('__unbound__');
  });
});
