import { describe, expect, it } from 'vitest';
import paradedb from '../src/exports/control';

describe('the names applications depend on', () => {
  it('keeps the id paradedb, which applications list and which names the contract signature row earlier versions left in existing databases', () => {
    expect(paradedb.id).toBe('paradedb');
  });
});
