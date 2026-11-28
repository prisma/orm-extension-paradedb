# Agents — ParadeDB extension for Prisma ORM

This repository holds `@prisma/orm-extension-paradedb`, the ParadeDB BM25 full-text search extension for Prisma ORM 8 on PostgreSQL, and a demo app. It is an extension built outside the Prisma ORM repository, from the packages Prisma publishes on npm.

## Start here

- [`README.md`](README.md) — what the repository is
- [`packages/orm-extension-paradedb/README.md`](packages/orm-extension-paradedb/README.md) — the user guide
- [`DEVELOPING.md`](DEVELOPING.md) — layout, the published-entrypoints rule, and the gaps found in the published packages
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — setup, checks, sign-off, and upgrading to a new Prisma ORM release
- [`.agents/rules/`](.agents/rules/) — rules for tests, casts, arktype, imports and commits

## Golden rules

- **Import Prisma ORM only through published `@prisma/orm-*` entrypoints.** Never `@internal/*` or `@repo/*`, and never a path inside a package's `dist`. If a published package lacks something, write a small substitute here and record the gap in `DEVELOPING.md`. [`DEVELOPING.md`](DEVELOPING.md#the-package-uses-only-what-prisma-publishes) says why.
- **The ORM packages are exact peer dependencies,** listed again as development dependencies at the same version. Move them only through the `prisma-8` skill's extension-upgrade flow ([`CONTRIBUTING.md`](CONTRIBUTING.md#upgrading-to-a-new-prisma-orm-release)).
- **Node.js:** use the shell's Node. Do not run a version switcher. If `node -v` does not satisfy `engines.node`, report it.
- Use `pnpm`, never `npm` or `npx`.
- Use `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test`, not hand-written `tsc` or `vitest` commands.
- A test that needs a database fails, with a message on how to start one, when it has none. It never skips.
- Use arktype, not zod.
- No file extensions in TypeScript imports.
- No `any`. No `@ts-expect-error` outside negative type tests, and never `@ts-nocheck`. Never suppress a Biome rule.
- No bare `as` casts in production code: [`no-bare-casts.mdc`](.agents/rules/no-bare-casts.mdc).
- User-facing errors are structured errors from `src/core/errors.ts`, never `throw new Error(...)`.
- No comments where clearer code says the same thing. Public doc comments are short.
- Write tests before changing the implementation. Test names omit "should".
- Sign off every commit with `git commit -s`, and stage files by name: [`git-staging.mdc`](.agents/rules/git-staging.mdc).
- Write Markdown with one paragraph per line, never wrapped by hand.

## Commands

```bash
pnpm install               # also installs the git hooks
pnpm build                 # build the package
pnpm typecheck
pnpm lint                  # pnpm lint:fix fixes what it can
pnpm test                  # unit tests (run pnpm build first)
pnpm test:database         # against a ParadeDB server: see CONTRIBUTING.md
pnpm fixtures:check        # committed contracts and migrations match their sources
```

CONTRIBUTING.md lists every check CI runs.

In `packages/orm-extension-paradedb`, `pnpm build:contract-space` re-emits the extension's contract after a change to `src/contract.prisma`.

## Core concepts

- **The pack** (`/pack`) is what a TypeScript contract lists under `extensions`. It registers the `bm25` index type and names the query operation types.
- **The control descriptor** (`/control`) is what `prisma.config.ts` lists under `extensions`. It carries the extension's own contract and migrations, which install `pg_search`, and the query operations.
- **The runtime descriptor** (`/runtime`) is what the client lists under `extensions`. It carries the query operations.
- **The contract space** is the extension's own contract and migration history, applied beside the application's. See [`DEVELOPING.md`](DEVELOPING.md#the-contract-space).

For how Prisma ORM itself works, read the [ORM repository's documentation](https://github.com/prisma/orm/tree/main/docs) and its [`prisma-8` skill](https://github.com/prisma/orm/tree/main/skills/prisma-8), which also ships inside the installed `@prisma/orm-*` packages.
