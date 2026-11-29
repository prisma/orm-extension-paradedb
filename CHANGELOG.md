# Changelog

Changes to `@prisma/orm-extension-paradedb`, newest first. A change goes under `Unreleased` in the pull request that makes it, and moves under its version's heading when that version is published.

## Unreleased

- **A database on the extension's first head now reaches the current head in one migration,** `20261129T0117_install_pg_search_from_first_head`, which creates `pg_search` where it is missing without naming a schema. The earlier route created it in schema `public`, where `pg_search` cannot be installed. Run `prisma contract emit` to write the new migration under `migrations/paradedb/`, then `prisma db migrate`.
- **The package is now developed and published from this repository,** [`prisma/orm-extension-paradedb`](https://github.com/prisma/orm-extension-paradedb), and no longer from the [Prisma ORM repository](https://github.com/prisma/orm). Its name, its entrypoints and its behaviour do not change, so applications change no imports. Its versions follow Prisma's release numbers: the first is `8.0.1-ea.0`, at Early Access, for Prisma release 8.0, so write `~8.0.1-ea.0` in your `package.json`. It now names `@prisma/orm-framework`, `@prisma/orm-family-sql` and `@prisma/orm-toolchain` as peer dependencies, accepting `^8.0.1`, where the release candidates listed them as ordinary dependencies; an application set up by `prisma orm init` already lists them.
