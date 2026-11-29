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
docker-compose.yaml                the ParadeDB server the database tests and the demo use, pinned by digest
scripts/                           the repository's checks, run by CI and by hand
```

The package is hand-written TypeScript, built with tsdown into `dist/`, which is all that is published.

## The package uses only what Prisma publishes

Every import of Prisma ORM code goes through a published `@prisma/orm-*` entrypoint: `@prisma/orm-framework`, `@prisma/orm-family-sql` and `@prisma/orm-toolchain` in the shipped code, and also `@prisma/orm-target-postgres`, `@prisma/orm-postgres` and the `prisma` CLI in the contract build, the migrations and the tests. Nothing imports the ORM repository's private `@internal/*` or `@repo/*` packages, and nothing may.

Why: this is the first Prisma 8 extension built outside the ORM repository, and it is built the way any outside author would build one. It must be possible to build, test and publish it from npm alone, and to hand it to another team. When the published packages lack something, we find out here first, and so does the ORM team. The ORM repository records the same rule for library integrations in [ADR 328](https://github.com/prisma/orm/blob/main/docs/architecture%20docs/adrs/ADR%20328%20-%20A%20library%20integration%20uses%20only%20published%20entrypoints%20and%20its%20models%20live%20in%20the%20application%20contract.md).

When the published packages lack something you need, do not reach into a package's `dist` or copy private code. Write a small substitute in this package, and record the gap below, so that it can be closed in the ORM repository.

### The entrypoints this repository imports

These are every `@prisma/orm-*` subpath imported here. The Prisma ORM repository may rename or remove published paths before release 8.0, so this list shows its maintainers what an outside extension relies on. `pnpm lint:entrypoints` fails when the list and the imports differ.

The package's `src/` folder, without the generated `contract.d.ts`, which is not published:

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
- `@prisma/orm-postgres/contract-types`
- `@prisma/orm-postgres/orm-client`
- `@prisma/orm-postgres/runtime`
- `@prisma/orm-postgres/static`
- `@prisma/orm-target-postgres/target/migration`
- `@prisma/orm-target-postgres/target/pack`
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
- The emitted `contract.d.ts` files are not published, so the package does not list `@prisma/orm-postgres`, which they import, as a peer. The tarball holds only `dist/` (`files` in the package's `package.json`), the descriptor bundles `contract.json` and the migrations' JSON as values, and no declaration in `dist/` imports a contract type: the published declarations import only `@prisma/orm-family-sql` and `@prisma/orm-framework`. `pnpm check:publish-deps` reads every JavaScript and declaration file in the tarball and fails on an import of a package that is not a dependency or a peer, so a change that ships a `contract.d.ts`, or a declaration that reaches one, fails there. Keep it that way: [ADR 329](https://github.com/prisma/orm/blob/main/docs/architecture%20docs/adrs/ADR%20329%20-%20An%20application%20lists%20the%20platform%20packages%20and%20our%20packages%20name%20each%20other%20as%20peers.md) says an extension lists the platform packages it uses and no facade, and lists a facade only when it uses that facade's own code, as the Supabase extension does with the client it wraps. Shipping the contract's types would tie this package to the PostgreSQL facade for types alone.
- Each `migrations/<name>/migration.ts` re-emits its `ops.json` and `migration.json` when run: `pnpm exec tsx migrations/<name>/migration.ts`. A published migration never changes, so re-run only the newest ones. The oldest, `20260601T0000_install_pg_search_extension`, was emitted by an earlier release and is kept as it was published.

The upgrade migration from the first head, `20261029T1342_declare_pg_search_extension`, runs `CREATE EXTENSION IF NOT EXISTS "pg_search" WITH SCHEMA "public"`, and `pg_search` can only be installed in schema `paradedb`. `20261129T0117_install_pg_search_from_first_head` goes from the first head straight to the current head with the statement the empty-database migration uses, so every database on the first head takes that shorter route instead, and the published migration is no longer reached.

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

Workaround: `overrides` in `pnpm-workspace.yaml` point the CLI's `@prisma/orm-toolchain` and `@prisma/orm-framework` at the version the package installs, so there is one copy. They exist only while no `prisma` release depends on the same toolchain: remove them as soon as one does, in the same change that moves to it. An application has no such overrides, and a leftover override would hide the mismatch an application meets. `pnpm lint:manifests` fails when an override differs from the installed version, when it is no longer needed, and when the CLI needs one that is missing; `pnpm check:publish-deps --for-publish`, which the publish workflow runs, refuses a tarball while any is present. `scripts/check-application.mjs` gives its scratch application the same overrides while they exist.

### A Prisma schema contract cannot use the `bm25` index type through the config

An application whose contract is a `.prisma` file, configured with `defineConfig` from `@prisma/orm-postgres/config`, gets `CONTRACT.VALIDATION_FAILED` for `@@index(..., type: "bm25", ...)`: "uses unregistered index type". ADR 210 shows that form of the index as supported, and `prisma contract print` writes it for the demo's TypeScript contract, so print's promise that emitting its output gives the same contract does not hold either.

The control descriptor does carry the index type (`src/exports/control.ts` spreads the pack's metadata, which holds `indexTypes`). It is lost on the way: the CLI gives a Prisma schema source only the configured extensions' ids, the PSL interpreter turns an id into a pack reference with no index types unless it is handed the real pack, and the facade's `defineConfig` calls the PSL provider without passing its `extensions` as `composedExtensionPackRefs`. The MySQL and SQLite facades do the same. The fix belongs in each SQL facade's `defineConfig`, in the ORM repository.

Workaround: the demo's round-trip test builds the contract entry with `prismaContract` from `@prisma/orm-family-sql/contract-psl/provider`, which takes `composedExtensionPackRefs`; that pulls in three entrypoints an application should not need. `examples/paradedb-demo/test/psl-round-trip.test.ts` also asserts the facade still refuses the index; when it stops refusing, switch the round trip to the facade and remove this entry.

### Declaration emit of an exported contract fails when pnpm installed the ORM packages

An application that exports a contract written with `defineContract` and builds with `declaration: true` gets `TS2742` ("cannot be named without a reference to `.pnpm/...`") under pnpm's default layout, even for a contract that uses no extension. The inferred type names modules such as `@prisma/orm-framework/contract/types`, `@prisma/orm-target-postgres/target/codec-types` and `temporal-spec`. TypeScript writes a reference only through a `node_modules` path the program resolved through, and an application, shaped as ADR 329 describes, lists the platform packages but imports only its facade, so TypeScript reaches them only through `.pnpm`. Importing those modules directly in the application's file removes their errors, which confirms the mechanism. `temporal-spec` is not one of the application's dependencies at all. The ORM repository's own declaration-emit test does not see this, because there the packages are workspace links. It affects every library, shared database package of a monorepo and project-references build that exports an inferred contract.

The fix belongs in the ORM: run its declaration-emit test against packed tarballs installed with pnpm into an application shaped as ADR 329 describes, and make the types an inferred contract names reachable through the facade's entrypoints.

Here: `scripts/check-application.mjs` (CI job `Application`) installs this package into such an application and asserts declaration emit still fails only with `TS2742`, for a contract with this package and one without. When it fails because the gap is closed, require that declaration emit passes there, and remove this entry. `test/declaration-emit.test.ts` resolves the ORM packages through this package's links (`preserveSymlinks`), where declaration emit passes, and requires no error for each contract that uses this package.

### A pack cannot say that its extension requires another

`pg_search` requires `vector`, and nothing in a pack can say so. A planned `CREATE EXTENSION` has no `CASCADE`, a pack's contract cannot declare `vector` beside the pgvector extension without the two conflicting when a command loads the configuration (ADR 321, decision 4), and contract spaces are applied in the order of their names (ADR 212), so composing pgvector does not install `vector` before `paradedb` needs it. Workaround: the user guide tells users to create `vector` themselves; see "Known problems in this package".

### The ORM's checks of an extension's data types and codecs are not published

The ORM repository checks every extension it ships against rules a pack author does not see: a codec says how its output type is given, a data type casts from an SQL expression, a data type survives the alter-type check (`sql-expression-registration.test.ts`, `rendered-output-types.test.ts` and `postgres-alter-type-check.test.ts` under `test/integration/`). They are internal tests, so an outside extension cannot run them on its own descriptors. ParadeDB contributes no data type and no codec today (`runtime.ts` has `codecs: () => []`), so nothing is lost yet. When it adds one, nothing checks it against those rules until the ORM publishes them in a form an extension can run.

### The ORM packages are pinned to a development build

The source moved here from the ORM repository's `main` branch, which is ahead of the newest release candidate, `8.0.0-rc.25`. It imports `postgres15` and `postgresDriver` from `@prisma/orm-postgres/config`, which that release does not export, and its contract and migration files are in the newer file format, which that release's toolchain does not write. So the packages are pinned to `8.0.0-rc.25-dev.25`, the build of `main` published under the `dev` tag.

The way off it:

- When a release candidate contains what the source needs, move to it with the upgrade flow ([`CONTRIBUTING.md`](./CONTRIBUTING.md#upgrading-to-a-new-prisma-orm-release)), and follow each later release candidate the same way. The run against the ORM's `dev` packages stays, as an early warning that the ORM's `main` breaks this package.
- Nothing is published from here before release 8.0. A version published on a release candidate would name that exact `8.0.0-rc.N` and could not accept `8.0.1`. The first publish is `8.0.1-ea.0`, with peers `^8.0.1`, right after release 8.0 is published: its release number is the first Prisma release it works with (ADR 330's convention for packages outside the ORM repository), it sorts above every `8.0.0-rc.N` the registry has, so update tools offer it, and Early Access says any release may change it. The manifest already carries that version, which names no published package; `pnpm check:publish-deps --for-publish` refuses a version that does not sort above the registry's highest. Remove this entry, and the CLI overrides, in that change.
- A version that names a development build is never published.

## Known problems in this package

It is checked by a test in `packages/orm-extension-paradedb/test/database/journey.test.ts` that asserts the problem, so the test fails once it is fixed: then remove the entry and make the test assert success.

- **`pg_search` requires `vector`, and the migrations do not create it.** `pg_search.control` names `requires = 'vector'`, and the migrations run `CREATE EXTENSION IF NOT EXISTS "pg_search"` without `CASCADE`. On the ParadeDB image every new database already has both, from `template1`, so applications there do not meet this; a database without `vector` does, and the user guide tells its owner to run `CREATE EXTENSION vector;` first. A migration cannot fix it now: a second migration from the empty contract would lose the tie-break to the existing one, declaring `vector` in this package's contract would conflict with the pgvector extension, which declares it too, and any move of the head makes every existing database fail `db verify` until it migrates. When the head next moves for its own reasons, write that move's empty-database migration with `CREATE EXTENSION IF NOT EXISTS "pg_search" CASCADE`, edited by hand in its `migration.ts`.

## Publishing

[`CONTRIBUTING.md`](./CONTRIBUTING.md#making-a-release) says how a release is made. The workflow publishes with npm's trusted publishing: the job asks GitHub for an OIDC token (`id-token: write`), and npm accepts it in place of a token because the package names this repository, workflow and environment as its trusted publisher. Nothing in the repository holds an npm token, and the workflow never sets `NODE_AUTH_TOKEN`: npm would use that and not try trusted publishing. The same identity signs the provenance statement npm shows beside each version. npm checks that the package's `repository` field names the repository that publishes, which `pnpm lint:manifests` keeps true.

The workflow keeps the identity away from code it does not need to run:

- Only the `publish` job has `id-token: write`, and it installs and builds nothing. It publishes the tarball that the `pack` job built, checked and uploaded, and that job has no identity.
- The `publish` job runs in the GitHub environment `npm-publish`. Only `main` may use that environment, and the trusted publisher names it, so GitHub refuses the identity to a run from any other branch, even one whose workflow file was changed. The workflow refuses other branches too, but a branch can change its own copy of the workflow, so the environment is what enforces it.
- Only the `release` job has `contents: write`, for the tag and the GitHub release.
- The jobs that build or publish what reaches npm restore no caches, so nothing another run saved reaches them.

### One-time setup

Someone with admin rights on the GitHub repository and owner rights on the `@prisma` scope on npm does this once, before the first publish from here. The bot account that maintains the repository has neither.

1. **On GitHub,** in the repository's **Settings → Environments**, open `npm-publish` (the first run of the publish job creates it; create it if it is not there). Under **Deployment branches and tags**, choose **Selected branches and tags** and add the rule `main`. Add no secrets to it.
2. **On npm,** on the package's **Settings** page on npmjs.com, under **Trusted Publisher**, add GitHub Actions with organization `prisma`, repository `orm-extension-paradedb`, workflow filename `publish.yml` and environment `npm-publish`.
3. **On npm, same page,** remove the trusted publisher that names the Prisma ORM repository (`prisma/orm`). That repository no longer has the package's code and no longer publishes it, so it would only be a second identity able to publish the name.
4. **On npm, same page,** under **Publishing access**, require two-factor authentication and disallow tokens. Trusted publishing still works, and no token, however it leaked, can publish the package.

## Code scanning

Code scanning is the organisation's default setup for CodeQL, which GitHub runs on pushes and pull requests; the repository has no CodeQL workflow of its own. While default setup is on, GitHub refuses results from an advanced CodeQL workflow, so a copy of the ORM repository's `codeql-analysis.yml` would only add a failing run.

The shared secret-detection workflow in `.github/workflows/pr-code-security.yml` is pinned to a commit of `prisma/.github`. That repository has no releases, so Dependabot never moves the pin: move it by hand to the commit the Prisma ORM repository's copy uses, whenever that one changes.

## Copying this repository

This repository is the reference for a Prisma ORM extension built outside the ORM repository, and the next one is expected to copy it. Most of it is general.

For any author outside the ORM repository:

- the root tooling: `biome.jsonc` with `biome-plugins/` (no bare casts, no bare throws, the restricted imports), `tsconfig.base.json`, `.husky/` and `lint-staged.config.mjs`, `scripts/check-commit-signoff.mjs`, `.tool-versions`, `.gitattributes`, `.gitignore`;
- `pnpm-workspace.yaml`'s lasting settings: `blockExoticSubdeps`, `minimumReleaseAge`, `trustPolicy`, `fetchRetries` and the catalog. Its `overrides` for the `prisma` CLI and the `minimumReleaseAgeExclude` entries for the ORM packages are temporary: they exist only while this repository follows a development build. Do not copy them. The nightly runs add the release-age exclusions they need themselves, so removing these does not break them;
- `scripts/`, apart from `regen-head-migrations.mjs`, which only an extension with a contract space needs. The scripts read the package's name, folder, repository and license from the manifests (`scripts/workspace.mjs`): the published package is the one workspace member without `"private": true`, and the repository and license are the root `package.json`'s. The rules for the 8.0 release candidates in `check-manifests.mjs` stop applying at release 8.0;
- `.github/workflows/ci.yml` apart from the `test-database` job, `publish.yml` (the package's folder is in its `paths` and its publish steps), `compat-dev.yml` apart from its database steps (its two runs and `scripts/use-orm-tag.mjs` are general), the setup action and Dependabot;
- `.agents/rules/`, `AGENTS.md`, `CLAUDE.md`, and `CONTRIBUTING.md` apart from its database and demo sections;
- the CLI-driven test helpers: `test/support/prisma-cli.ts`, the declaration-emit test, the space-id test and the PSL round trip.

For a package Prisma publishes, also: `.github/workflows/pr-code-security.yml`, which calls the Prisma organisation's shared workflow with its secrets; `CODEOWNERS`, which names a Prisma team; the issue templates' links; and the `@prisma` scope, on which publishing needs Prisma's rights. A community package is named `prisma-orm-<name>` instead (ADR 308), chooses its own license, and sets up its own secret scanning.

ParadeDB's own, replace: the package's source, contract and migrations; `docker-compose.yaml`, the database tests and `test/support/paradedb-server.ts`; the demo.

What to change in a copy: the root `package.json`'s `name`, `license` and `repository`; the package's `name`, `repository` and `keywords`; `CODEOWNERS`; the `CI` job's list of jobs, if the jobs change; and `DEVELOPING.md`'s entrypoint lists, which `pnpm lint:entrypoints` then keeps true.

Biome refuses `@internal/*` and `@repo/*` imports because those are the ORM repository's private packages, and outside it the package manager would look them up on the public registry. A copy that wants a private workspace package of its own, such as shared test helpers, gives it another name. This repository copies its server helper into the package and the demo instead, so that the published package's tarball names no private package.
