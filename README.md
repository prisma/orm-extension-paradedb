# ParadeDB extension for Prisma ORM

BM25 full-text search for [Prisma ORM 8](https://github.com/prisma/orm) on PostgreSQL, powered by [ParadeDB](https://paradedb.com)'s `pg_search`.

```bash
pnpm add @prisma/orm-extension-paradedb
```

```ts
const rows = await db.orm.public.Item.where((item) => item.description.paradeDbMatch('laptop'))
  .orderBy((item) => item.id.paradeDbScore().desc())
  .limit(10)
  .all();
```

**[The user guide](./packages/orm-extension-paradedb/README.md)** covers installing the package, declaring a BM25 index, the search functions, and how the extension installs `pg_search` in your database. It is also the page npm shows for the package.

## What is in this repository

| Path | What it is |
| --- | --- |
| [`packages/orm-extension-paradedb`](./packages/orm-extension-paradedb) | The published package, `@prisma/orm-extension-paradedb`. |
| [`examples/paradedb-demo`](./examples/paradedb-demo) | A demo app that runs every search function against ParadeDB in Docker. |

The package moved here from the [Prisma ORM repository](https://github.com/prisma/orm), with its history. Applications see no change: the package keeps its name and its entrypoints.

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) to set up the repository and run its checks, and [`DEVELOPING.md`](./DEVELOPING.md) for how the code is laid out and the rules it follows. Security reports follow [`SECURITY.md`](./SECURITY.md).

## License

[Apache-2.0](./LICENSE).
