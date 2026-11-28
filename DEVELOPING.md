# Developing the ParadeDB extension

This file is for people changing the code. [`CONTRIBUTING.md`](./CONTRIBUTING.md) covers setup, checks and pull requests; the [package README](./packages/orm-extension-paradedb/README.md) is the user guide.

## Layout

```text
packages/orm-extension-paradedb/   the published package
  src/exports/                     one file per entrypoint: control, index-types, operation-types, pack, runtime
  src/core/                        the query operations, the proximity chain, errors and constants
  src/types/                       the bm25 index type and the operation types
  src/contract.prisma              the extension's own contract: it declares pg_search
  src/contract.json, contract.d.ts emitted from contract.prisma by `pnpm build:contract-space`
  src/contract-types.ts            the types the emitted contract.d.ts imports, through `#contract-types`
  migrations/                      the extension's migrations, which install pg_search
  prisma.config.ts                 the config `prisma contract emit` reads for the extension's contract
  test/                            unit tests
examples/paradedb-demo/            an application that uses the package from the workspace
```

The package is hand-written TypeScript, built with tsdown into `dist/`, which is all that is published.

## The package uses only what Prisma publishes

Every import of Prisma ORM code goes through a published `@prisma/orm-*` entrypoint: `@prisma/orm-framework`, `@prisma/orm-family-sql` and `@prisma/orm-toolchain` in the shipped code, and also `@prisma/orm-target-postgres`, `@prisma/orm-postgres` and the `prisma` CLI in the contract build, the migrations and the tests. Nothing imports the ORM repository's private `@internal/*` or `@repo/*` packages, and nothing may.

Why: this is the first Prisma 8 extension built outside the ORM repository, and it is built the way any outside author would build one. It must be possible to build, test and publish it from npm alone, and to hand it to another team. When the published packages lack something, we find out here first, and so does the ORM team. The ORM repository records the same rule for library integrations in [ADR 328](https://github.com/prisma/orm/blob/main/docs/architecture%20docs/adrs/ADR%20328%20-%20A%20library%20integration%20uses%20only%20published%20entrypoints%20and%20its%20models%20live%20in%20the%20application%20contract.md).

When the published packages lack something you need, do not reach into a package's `dist` or copy private code. Write a small substitute in this package, and record the gap below, so that it can be closed in the ORM repository.

### How the package depends on the ORM

The `@prisma/orm-*` packages that the shipped code imports are peer dependencies, at one exact version until release 8.0, and the same packages are development dependencies at the same version, for the build and the tests. A peer dependency means an application has one copy of each ORM package, shared by its client and this extension, and the package manager reports a version this extension does not accept. The [extension-upgrade flow](https://github.com/prisma/orm/blob/main/skills/prisma-8/references/upgrade-extension.md#exact-pin-rule) explains the rule; [`CONTRIBUTING.md`](./CONTRIBUTING.md#upgrading-to-a-new-prisma-orm-release) says how to move to a new release.

`arktype` is an ordinary dependency, because the `bm25` index type validates its options with it.

## The contract space

The extension owns a small contract and migrations of its own, which the ORM applies beside an application's: they install the `pg_search` extension. The descriptor in `src/exports/control.ts` imports the emitted `contract.json`, each migration's `migration.json` and `ops.json`, and `migrations/refs/head.json`, so they are bundled into `dist/control.mjs`.

- After changing `src/contract.prisma`, run `pnpm build:contract-space` in the package. It runs `prisma contract emit` with `prisma.config.ts`.
- Each `migrations/<name>/migration.ts` re-emits its `ops.json` and `migration.json` when run: `pnpm exec tsx migrations/<name>/migration.ts`. A published migration never changes, so re-run only the newest ones. The oldest, `20260601T0000_install_pg_search_extension`, was emitted by an earlier release and is kept as it was published.

## Code rules

- No `any`, and no bare `as` casts outside tests. Narrow with a type predicate, or use `castAs` and `blindCast` from `@prisma/orm-framework/utils/casts`. A Biome plugin reports bare casts.
- User-facing errors are structured errors (`src/core/errors.ts`), never `throw new Error(...)`. A Biome plugin reports bare throws in the package.
- arktype, not zod.
- No file extensions in TypeScript imports.
- No comments where clearer code says the same thing.

The rules in [`.agents/rules/`](./.agents/rules/) give the details.

## Gaps in the published packages

Each entry is something an outside extension author hits too.

### The `prisma` CLI brings its own copy of the toolchain

The `prisma` package depends on one exact `@prisma/orm-toolchain` and `@prisma/orm-framework` as ordinary dependencies, and imports its ORM commands from that copy. When the workspace's ORM packages are any other version, the CLI runs the older toolchain against the newer config, without a warning. Here it wrote `src/contract.json` in the earlier file format (`"schemaVersion": "1"` where the current toolchain writes `"formatVersion": 1`).

Workaround: `overrides` in `pnpm-workspace.yaml` point the CLI's `@prisma/orm-toolchain` and `@prisma/orm-framework` at the workspace's versions, so there is one copy. When you move to a release candidate, use the `prisma` version that depends on that release's toolchain, and keep the overrides at the same version.

### The ORM packages are pinned to a build of the ORM's `main`, not to a release candidate

The source moved here from the ORM repository's `main` branch, which was ahead of the newest release candidate, `8.0.0-rc.25`: it uses functions that release does not have, such as `postgresContractCapabilities` in `@prisma/orm-postgres/config`, and it reads and writes the newer file format. So the packages are pinned to `8.0.0-rc.25-dev.25`, the build of `main` published under the `dev` tag. Before this package is published, move to the next release candidate with the upgrade flow and remove this entry.
