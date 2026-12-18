# @prisma/orm-extension-paradedb

BM25 full-text search for Prisma ORM 8 on PostgreSQL, powered by [ParadeDB](https://paradedb.com)'s `pg_search`.

The extension adds a `bm25` index type to your contract and ParadeDB's search operators and functions to your queries. It does not install `pg_search`: your contract declares it, and your migrations create it. See [Declare `pg_search`](#declare-pg_search).

> **Maturity level: Early Access.** Any release may change it. Until Prisma 8.0, its versions are Prisma's release candidates: write the same exact version as your other Prisma packages, such as `8.0.0-rc.29`. When a release candidate has no version of this package, stay on the newest one that has, or move to a later one that has: `8.0.0-rc.26` and `8.0.0-rc.27` have none, so go from `8.0.0-rc.25` straight to `8.0.0-rc.28`. From Prisma 8.0 its versions are `8.0.1-ea.N`: write `~8.0.1-ea.0`. See [Versions and support](https://github.com/prisma/orm/blob/main/docs/oss/versioning.md#maturity-levels).

## Install

Install it beside your database package, `@prisma/orm-postgres`:

```bash
pnpm add @prisma/orm-extension-paradedb
```

The package names `@prisma/orm-framework` and `@prisma/orm-family-sql` as peer dependencies. Your application already lists them beside `@prisma/orm-postgres`, and they must be the versions this package accepts. pnpm, Yarn and Bun print a peer dependency warning when they are not, so read the warnings after installing.

Your database server must have ParadeDB's `pg_search` available to install. The [`paradedb/paradedb`](https://hub.docker.com/r/paradedb/paradedb) Docker image has it.

## Set it up

Add the extension to `prisma.config.ts`:

```ts
import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: ormConfig({
    contract: './prisma/contract.ts',
    output: './src/prisma',
    extensions: [paradedb],
    db: { connection: process.env['DATABASE_URL'] ?? '' },
  }),
});
```

And to your client:

```ts
import paradedb from '@prisma/orm-extension-paradedb/runtime';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d';
import contractJson from './contract.json' with { type: 'json' };

export const db = postgres({
  contract: contractFromJson<Contract>(contractJson),
  extensions: [paradedb],
});
```

## Declare a BM25 index

In a contract written in TypeScript, list the pack under `extensions` and declare the index with `constraints.index(...)`, `type: 'bm25'`:

```ts
import paradedb from '@prisma/orm-extension-paradedb/pack';
import { int4Column, textColumn } from '@prisma/orm-postgres/adapter/column-types';
import {
  defineContract,
  extension,
  postgres18,
  postgresDriver,
  unbound,
} from '@prisma/orm-postgres/contract-builder';

export const contract = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver], extensions: { paradedb } },
  ({ field, model }) => {
    const Item = model('Item', {
      fields: {
        id: field.column(int4Column).id(),
        description: field.column(textColumn),
      },
    });

    return {
      entities: [extension('pg_search', { namespace: unbound })],
      models: {
        Item: Item.sql(({ cols, constraints }) => ({
          table: 'item',
          indexes: [
            constraints.index([cols.id, cols.description], {
              type: 'bm25',
              options: { key_field: 'id' },
              name: 'item_bm25_idx',
            }),
          ],
        })),
      },
    };
  },
);
```

Prisma creates it with `CREATE INDEX … USING bm25 (…) WITH (key_field='id')`.

`key_field` is required. It names a unique column that identifies each row, usually the primary key. Per-column tokenizer settings are not supported yet.

## Search

The extension adds these functions to the query builder and to the ORM client:

| Function | SQL | What it does |
| --- | --- | --- |
| `paradeDbMatch(column, query)` | `@@@` | Matches the query against the column. The query can be text or a structured query below. |
| `paradeDbMatchAny(column, query)` | `\|\|\|` | Matches rows that contain any of the query's terms. |
| `paradeDbMatchAll(column, query)` | `&&&` | Matches rows that contain all of the query's terms. |
| `paradeDbTerm(column, query)` | `===` | Matches an exact term. |
| `paradeDbPhrase(column, query)` | `###` | Matches the query as a phrase. |
| `paradeDbScore(keyColumn)` | `pdb.score` | The BM25 relevance score of the row. |
| `paradeDbFuzzy(query, distance)` | `::pdb.fuzzy(n)` | Matches terms within an edit distance. |
| `paradeDbBoost(query, weight)` | `::pdb.boost(n)` | Weights a query's score. |
| `paradeDbConst(query, value)` | `::pdb.const(n)` | Gives every match a constant score. |
| `paradeDbSlop(query, slop)` | `::pdb.slop(n)` | Allows that many words between a phrase's terms. |
| `paradeDbProximity(term).within(distance, term, { ordered })` | `##`, `##>` | Matches terms within a distance of each other, in order when `ordered` is true. Chain `within` for more terms, and pass the chain to `paradeDbMatch`. |

With the query builder:

```ts
const plan = db.sql.public.item
  .select('id', 'description')
  .select('score', (f, fns) => fns.paradeDbScore(f.id))
  .where((f, fns) => fns.paradeDbMatch(f.description, 'wireless headphones'))
  .orderBy((f, fns) => fns.paradeDbScore(f.id), { direction: 'desc' })
  .limit(10)
  .build();
const rows = await db.query(plan);
```

With the ORM client:

```ts
const rows = await db.orm.public.Item.where((item) => item.description.paradeDbMatch('laptop'))
  .orderBy((item) => item.id.paradeDbScore().desc())
  .limit(10)
  .all();
```

## Declare `pg_search`

Your contract declares the `pg_search` PostgreSQL extension; this package declares none. In PSL:

```prisma
namespace unbound {
  extension pg_search {}
}
```

In a TypeScript contract, return `entities: [extension('pg_search', { namespace: unbound })]` from the `defineContract` callback, as in the example above, with `extension` and `unbound` from `@prisma/orm-postgres/contract-builder`.

`prisma db init`, `prisma db update` and `prisma db migrate` then create `pg_search` if it is missing, and `prisma db sign` and `prisma db verify` check that it is installed. Without the declaration, Prisma neither creates nor checks it, and on a database that lacks it, creating a BM25 index fails.

Where the declaration says the extension is:

| Declaration | Where | For `pg_search` |
| --- | --- | --- |
| `namespace unbound { extension pg_search {} }` | any schema on the connection's search path, except Prisma's own schema `prisma` | Use this one. `pg_search` is created with no schema named, and PostgreSQL puts it in `paradedb`. |
| `extension pg_search {}` | schema `public` | Fails: `pg_search` installs only into its own schema, `paradedb`. |

`pg_search` always installs into schema `paradedb`, which its control file names. Your columns and queries use its operators and types with no schema, so `paradedb` must be on the search path of every connection, the migration connection included. PostgreSQL's default search path (`"$user", public`) does not include it. Add it, for example for the whole database:

```sql
ALTER DATABASE mydb SET search_path TO "$user", public, paradedb;
```

`prisma db verify` fails, naming the schema and the search path, when `paradedb` is not on it.

`pg_search` requires the `vector` extension, and Prisma creates `pg_search` without `CASCADE`. The ParadeDB Docker image installs both in `template1`, so every new database on it has them. On another server, run `CREATE EXTENSION vector;` in the database before `prisma db init`.

### Upgrading from a version with a contract space

Versions up to `8.0.0-rc.29` declared `pg_search` in a contract of their own and wrote its migrations under `migrations/paradedb/`. Upgrade this package together with Prisma ORM, to a release that removes extension contract spaces (the first is the development build `8.0.1-dev.116`), then:

1. Add the declaration above to your contract. `namespace unbound` matches what those versions declared, so a database they set up needs no change.
2. Run `prisma contract emit`. It removes `migrations/paradedb/`. Keep `migrations/snapshots/`: Prisma reads it to recognise the old `paradedb` contract signature row as one it may remove.
3. Run `prisma migration plan` and `prisma db migrate` as usual, or `prisma db sign` if you adopt databases that way. On a database that already has `pg_search`, the new migration's `CREATE EXTENSION IF NOT EXISTS` does nothing, and the command removes the old `paradedb` signature row.

A project upgrading from a release candidate before `8.0.0-rc.29` must first deploy `8.0.0-rc.29` to every database as its upgrade instructions say: `prisma db sign --no-advance-ref`, then `prisma db migrate`. The sign moves the `paradedb` row to the renamed hash. If it skipped that, a database's old `paradedb` signature row names a contract whose snapshot `8.0.0-rc.29`'s upgrade script renamed, and Prisma reports the row as an orphan. Restore that `migrations/snapshots/<old hash>/` folder from version control, and the next command that writes contract signatures removes the row.

## Entrypoints

| Entrypoint | What it is |
| --- | --- |
| `/control` | The extension for `prisma.config.ts`: its query operations. |
| `/runtime` | The extension for the client. |
| `/pack` | The pack a TypeScript contract lists under `extensions`. It has no runtime imports. |
| `/index-types` | The `bm25` index type and the shape of its options. |
| `/operation-types` | The types an emitted contract refers to. |

## Not supported yet

- Per-column and per-expression tokenizer settings.
- Highlighting, snippets and aggregation functions.

## Links

- [ParadeDB documentation](https://docs.paradedb.com/)
- [Source and issues](https://github.com/prisma/orm-extension-paradedb)
- [Changelog](https://github.com/prisma/orm-extension-paradedb/blob/main/CHANGELOG.md)
