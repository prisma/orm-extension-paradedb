import { describe, expect, inject, it } from 'vitest';
import { ormClientBm25TopMatches } from '../../src/orm-client/bm25-top-matches';
import { db } from '../../src/prisma/db';
import { bm25Match } from '../../src/queries/bm25-match';
import { bm25TopByScore } from '../../src/queries/bm25-top-by-score';

describe('BM25 search against ParadeDB', { timeout: 10_000 }, () => {
  async function withRuntime(fn: () => Promise<void>): Promise<void> {
    const runtime = await db.connect({ url: inject('databaseUrl') });
    try {
      await fn();
    } finally {
      await runtime.close();
    }
  }

  it('paradeDbMatch returns the rows whose description matches the query', async () => {
    await withRuntime(async () => {
      const rows = await bm25Match('headphones');
      expect(rows).toEqual([
        {
          id: 4,
          description: 'Noise cancelling over-ear headphones',
          category: 'electronics',
          rating: 5,
        },
      ]);
    });
  });

  it('paradeDbScore orders matching rows by descending relevance', async () => {
    await withRuntime(async () => {
      const rows = await bm25TopByScore('laptop');
      expect(rows.length).toBeGreaterThan(0);
      const scores = rows.map((row) => row.score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    });
  });

  it('the ORM client returns the top matches', async () => {
    await withRuntime(async () => {
      const rows = await ormClientBm25TopMatches('laptop', 5);
      expect(rows.map((row) => row.id)).toContain(6);
      expect(rows.every((row) => row.description.toLowerCase().includes('laptop'))).toBe(true);
    });
  });
});
