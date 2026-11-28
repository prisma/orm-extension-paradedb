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
  migrations/                      the extension's migrations, which install pg_search
  prisma.config.ts                 the config `prisma contract emit` reads, written with @prisma/orm-postgres/config
  tsconfig.contract.json           typechecks the emitted contract.d.ts files without skipLibCheck
  test/                            unit tests
  test/database/                   tests against a ParadeDB server, through the prisma CLI
examples/paradedb-demo/            an application that uses the package from the workspace
  test/database/                   BM25 searches against a ParadeDB server
scripts/                           the repository's checks, run by CI and by hand
```

The package is hand-written TypeScript, built with tsdown into `dist/`, which is all that is published.

## The package uses only what Prisma publishes

Every import of Prisma ORM code goes through a published `@prisma/orm-*` entrypoint: `@prisma/orm-framework`, `@prisma/orm-family-sql` and `@prisma/orm-toolchain` in the shipped code, and also `@prisma/orm-target-postgres`, `@prisma/orm-postgres` and the `prisma` CLI in the contract build, the migrations and the tests. Nothing imports the ORM repository's private `@internal/*` or `@repo/*` packages, and nothing may.

Why: this is the first Prisma 8 extension built outside the ORM repository, and it is built the way any outside author would build one. It must be possible to build, test and publish it from npm alone, and to hand it to another team. When the published packages lack something, we find out here first, and so does the ORM team. The ORM repository records the same rule for library integrations in [ADR 328](https://github.com/prisma/orm/blob/main/docs/architecture%20docs/adrs/ADR%20328%20-%20A%20library%20integration%20uses%20only%20published%20entrypoints%20and%20its%20models%20live%20in%20the%20application%20contract.md).

When the published packages lack something you need, do not reach into a package's `dist` or copy private code. Write a small substitute in this package, and record the gap below, so that it can be closed in the ORM repository.

### The entrypoints this repository imports

These are every `@prisma/orm-*` subpath imported here. The Prisma ORM repository may rename or remove published paths before release 8.0, so this list shows its maintainers what an outside extension relies on. `pnpm lint:entrypoints` fails when the list and the imports differ.

The package's `src/` folder:

<!-- entrypoints:shipped -->
- `@prisma/orm-family-sql/contract/index-types`
- `@prisma/orm-family-sql/contract/types`
- `@prisma/orm-family-sql/family/control`
- `@prisma/orm-family-sql/relational-core/ast`
- `@prisma/orm-family-sql/relational-core/expression`
- `@prisma/orm-family-sql/runtime`
- `@prisma/orm-framework/contract/types`
- `@prisma/orm-framework/utils/internal-error`
- `@prisma/orm-framework/utils/structured-error`
- `@prisma/orm-postgres/contract-types`
- `@prisma/orm-toolchain/migration-tools/spaces`
<!-- /entrypoints:shipped -->

The contract build, the migrations, the tests and the demo also import:

<!-- entrypoints:development -->
- `@prisma/orm-family-sql/contract-psl/provider`
- `@prisma/orm-family-sql/contract/canonicalization-hooks`
- `@prisma/orm-family-sql/operations`
- `@prisma/orm-family-sql/orm-client`
- `@prisma/orm-framework/utils/defined`
- `@prisma/orm-postgres/adapter/column-types`
- `@prisma/orm-postgres/config`
- `@prisma/orm-postgres/contract-builder`
- `@prisma/orm-postgres/orm-client`
- `@prisma/orm-postgres/runtime`
- `@prisma/orm-postgres/static`
- `@prisma/orm-target-postgres/target/migration`
- `@prisma/orm-target-postgres/target/pack`
- `@prisma/orm-target-postgres/target/prisma7-binding`
- `@prisma/orm-target-postgres/target/types`
- `@prisma/orm-toolchain/migration-tools/constants`
- `@prisma/orm-toolchain/migration-tools/hash`
- `@prisma/orm-toolchain/migration-tools/migration-graph`
<!-- /entrypoints:development -->

### How the package depends on the ORM

The `@prisma/orm-*` packages that the shipped code imports are peer dependencies, at one exact version until release 8.0, and the same packages are development dependencies at the same version, for the build and the tests. A peer dependency means an application has one copy of each ORM package, shared by its client and this extension, and the package manager reports a version this extension does not accept. The [extension-upgrade flow](https://github.com/prisma/orm/blob/main/skills/prisma-8/references/upgrade-extension.md#exact-pin-rule) explains the rule; [`CONTRIBUTING.md`](./CONTRIBUTING.md#upgrading-to-a-new-prisma-orm-release) says how to move to a new release.

`arktype` is an ordinary dependency, because the `bm25` index type validates its options with it.

## The contract space

The extension owns a small contract and migrations of its own, which the ORM applies beside an application's: they install the `pg_search` extension. The descriptor in `src/exports/control.ts` imports the emitted `contract.json`, each migration's `migration.json` and `ops.json`, and `migrations/refs/head.json`, so they are bundled into `dist/control.mjs`.

- After changing `src/contract.prisma`, run `pnpm build:contract-space` in the package. It runs `prisma contract emit` with `prisma.config.ts`, which uses the database package's `defineConfig`, as an application does. The emitted `contract.d.ts` imports its types from `@prisma/orm-postgres/contract-types`.
- `pnpm typecheck` also checks the emitted `contract.d.ts` files, including the migration snapshots, without `skipLibCheck`, so a name the emitter imports that the published types module lacks fails the check.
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

The `prisma` package depends on one exact `@prisma/orm-toolchain` and `@prisma/orm-framework` as ordinary dependencies, and imports its ORM commands from that copy. That is the recorded design: [ADR 329](https://github.com/prisma/orm/blob/main/docs/architecture%20docs/adrs/ADR%20329%20-%20An%20application%20lists%20the%20platform%20packages%20and%20our%20packages%20name%20each%20other%20as%20peers.md) says the command-line tool carries a copy of its own, and the ORM's maturity project proposes the tool's version rules as a project of their own, in which the tool compares its toolchain with the project's ORM packages and stops when they are on different minors ([proposal](https://github.com/prisma/orm/blob/main/projects/maturity-versions-and-dependencies/plan.md#proposed-split-the-command-line-tools-rules-as-their-own-project)).

What we found here is a case that check would not catch. When the workspace's ORM packages are a different version from the CLI's toolchain, the CLI runs its own toolchain against the newer config, without a warning. Here `prisma@8.0.0-rc.36`, whose toolchain is `8.0.0-rc.25`, wrote `src/contract.json` in the earlier file format (`"schemaVersion": "1"`, where `8.0.0-rc.25-dev.25` writes `"formatVersion": 1`). Both versions belong to release 8.0, so a check that compares major and minor would let them run together.

Workaround: `overrides` in `pnpm-workspace.yaml` point the CLI's `@prisma/orm-toolchain` and `@prisma/orm-framework` at the peer version, so there is one copy. They must equal the peer version exactly. They exist only while no `prisma` release depends on the same toolchain as the peers: remove them as soon as one does, in the same change that moves to it. An application has no such overrides, and a leftover override would hide the mismatch an application meets.

### A Prisma schema contract cannot use the `bm25` index type through the config

An application whose contract is a `.prisma` file, configured with `defineConfig` from `@prisma/orm-postgres/config`, gets `CONTRACT.VALIDATION_FAILED` for `@@index(..., type: "bm25", ...)`: "uses unregistered index type". The config's `extensions` carry the control descriptor, which has no index types, and `defineConfig` gives the Prisma schema source no extension packs. `prisma contract print` writes exactly that PSL for the demo's TypeScript contract, so print's promise that emitting its output gives the same contract does not hold for a contract with a `bm25` index.

Workaround: the demo's round-trip test builds the contract entry with `prismaContract` from `@prisma/orm-family-sql/contract-psl/provider`, which takes `composedExtensionPackRefs`. That is a lower-level API than an application should need. A BM25 index in a Prisma schema is not something the package offers yet, so applications use a TypeScript contract for it.

### Declaration emit of an exported contract fails when pnpm installed the ORM packages

An application that exports a contract written with `defineContract` and builds with `declaration: true` gets `TS2742` ("cannot be named without a reference to `.pnpm/...`") when pnpm installed the packages from npm, even for a contract that uses no extension. The inferred type names modules such as `@prisma/orm-framework/contract/types`, `@prisma/orm-target-postgres/target/codec-types` and `temporal-spec`, which TypeScript reaches only through pnpm's `.pnpm` folder. The ORM repository's own declaration-emit test does not see this, because there the packages are workspace links.

Workaround: none needed here, since this package exports no contract. `test/declaration-emit.test.ts` compares each contract that uses this package with the same contract without it, so it checks that this package adds no type that cannot be named.

### The ORM packages are pinned to a development build

The source moved here from the ORM repository's `main` branch, which is ahead of the newest release candidate, `8.0.0-rc.25`. It imports `postgres15` and `postgresDriver` from `@prisma/orm-postgres/config`, which that release does not export, and its contract and migration files are in the newer file format, which that release's toolchain does not write. So the packages are pinned to `8.0.0-rc.25-dev.25`, the build of `main` published under the `dev` tag.

The way off it:

- When a release candidate contains what the source needs, move to it with the upgrade flow ([`CONTRIBUTING.md`](./CONTRIBUTING.md#upgrading-to-a-new-prisma-orm-release)), and follow each later release candidate the same way. The run against the ORM's `dev` packages stays, as an early warning that the ORM's `main` breaks this package.
- Nothing is published from here before release 8.0. A version published on a release candidate would name that exact `8.0.0-rc.N` and could not accept `8.0.1`. The first publish is `0.18.0`, accepting `^8.0.1`, right after release 8.0 is published. Remove this entry, and the CLI overrides, in that change.
- A version that names a development build is never published.
