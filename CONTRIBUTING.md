# Contributing to the ParadeDB extension for Prisma ORM

Thanks for your interest. This repository holds one package, [`@prisma/orm-extension-paradedb`](./packages/orm-extension-paradedb), which adds ParadeDB's BM25 full-text search to Prisma ORM 8 on PostgreSQL, and a demo app that uses it. [`DEVELOPING.md`](./DEVELOPING.md) explains how the repository is laid out and the rules the code follows.

## Before you start a substantive change

For typo fixes, documentation fixes, small bug fixes and obvious improvements, open a pull request.

For anything larger, such as a new query operation, a new index option or a refactor, please open an issue first, so that we can agree the direction before you spend time on it. Maintainers reply within 5 business days.

A bug in Prisma ORM itself belongs in [the ORM repository](https://github.com/prisma/orm/issues). If you are not sure which side a bug is on, open it here and we will move it.

## Prerequisites

- **Node.js** matching `engines.node` in [`package.json`](./package.json) (`>=24`). We recommend [`mise`](https://mise.jdx.dev/), which reads the version from `.tool-versions`.
- **pnpm** through Corepack: run `corepack enable`, and every `pnpm` command uses the version that `packageManager` in `package.json` names.
- **git**, with sign-off on every commit (see [DCO](#developer-certificate-of-origin-dco) below).
- **Docker**, only to run the demo against a real ParadeDB database.

## Setup

```bash
git clone https://github.com/prisma/orm-extension-paradedb.git
cd orm-extension-paradedb

corepack enable
pnpm install --frozen-lockfile
pnpm build
```

`pnpm install` also installs the git hooks: one checks that each commit is signed off, the other formats and lints the files you stage.

## Running checks

| What | Command |
| --- | --- |
| Build the package | `pnpm build` |
| Type errors | `pnpm typecheck` |
| Lint and formatting | `pnpm lint` (`pnpm lint:fix` fixes what it can) |
| Unit tests | `pnpm test` |

Before opening a pull request:

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
```

### The demo against a real database

The demo in [`examples/paradedb-demo`](./examples/paradedb-demo) runs against a ParadeDB server in Docker:

```bash
cd examples/paradedb-demo
cp .env.example .env
pnpm docker:up
pnpm db:init
pnpm seed
DATABASE_URL=postgres://postgres:postgres@localhost:5434/demo pnpm test
pnpm docker:down
```

Without `DATABASE_URL`, the demo's database test is skipped today. It will fail instead, with a message on how to start the database, once the tests that run against ParadeDB are set up in CI.

### The extension's contract and migrations

The extension ships a contract and migrations of its own, which install `pg_search` in the application's database. After you change `packages/orm-extension-paradedb/src/contract.prisma`, run `pnpm build:contract-space` in that package and commit the files it writes. [`DEVELOPING.md`](./DEVELOPING.md#the-contract-space) says more.

## Developer Certificate of Origin (DCO)

Every commit in a pull request must be signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org/). The sign-off states that you have the right to submit the contribution under the project's license (Apache-2.0). It is not a Contributor License Agreement and does not transfer copyright.

Sign off a commit with `git commit -s`:

```bash
git commit -s -m "fix: the proximity chain accepts an empty list of steps"
```

This adds:

```text
Signed-off-by: Your Name <your.email@example.com>
```

The name and email must match the commit's author. If you forget, sign off the most recent commit with:

```bash
git commit --amend --signoff
```

The `commit-msg` hook refuses a commit without a matching sign-off.

## Pull request expectations

1. **Link the issue** you opened, or write "small change" if you did not open one.
2. **Say why**, in one or two sentences, not file by file what.
3. **List the checks you ran.**
4. **Sign off every commit.**

Some conventions that save review rounds:

- **One logical change per pull request.**
- **Conventional commit titles**, such as `feat: add the pdb.snippet function` or `fix: …`. Common prefixes are `feat`, `fix`, `chore`, `docs`, `refactor` and `test`.
- **Tests in the same pull request** as the change in behaviour.
- **Fix the cause everywhere it occurs**, not only the place the issue reports. Say in the description where you looked.
- **A user-visible change gets a line** under `Unreleased` in [`CHANGELOG.md`](./CHANGELOG.md).

## Upgrading to a new Prisma ORM release

This repository is an outside extension of Prisma ORM: it gets the `@prisma/orm-*` packages from npm, as any extension author does. To move to a new ORM release, follow the extension-upgrade flow of the `prisma-8` agent skill, which ships inside the installed ORM packages. Run `pnpm exec prisma skills sync` to copy the skill into your agent's skill folder, then ask the agent to upgrade the extension, or follow [`references/upgrade-extension.md`](https://github.com/prisma/orm/blob/main/skills/prisma-8/references/upgrade-extension.md) by hand.

In short, for each step from the installed release to the new one:

1. Set every `@prisma/orm-*` entry under `peerDependencies` and `devDependencies` in `packages/orm-extension-paradedb/package.json`, and every one in `examples/paradedb-demo/package.json`, to the new version. Until release 8.0 that is one exact version: today the ORM's development build (`8.0.0-rc.25-dev.25`, see [`DEVELOPING.md`](./DEVELOPING.md#the-orm-packages-are-pinned-to-a-development-build)), and each release candidate (`8.0.0-rc.N`) from the first one that contains what the source needs. From release 8.0, the ranges the flow gives. The first publish waits for release 8.0.
2. Move the `prisma` CLI in `pnpm-workspace.yaml` to the version that depends on the same `@prisma/orm-toolchain`. If such a version exists, delete the `overrides` there. If none does yet, set each override to exactly the new version ([`DEVELOPING.md`](./DEVELOPING.md#the-prisma-cli-brings-its-own-copy-of-the-toolchain) says why).
3. Run `pnpm install`.
4. The demo is an application, so apply the skill's application flow (`references/upgrade-app.md`) to it first. Then, in `packages/orm-extension-paradedb`, run the pin check in step 3 of the extension flow and apply the step's extension upgrade instructions. The pin check is for the extension only; it fails on the demo by design. Then run the checks above.
5. Commit the step on its own, as `chore: upgrade @prisma/orm-* to <version>`.

If the flow gets something wrong for this repository, fix the flow in the ORM repository, so that the next outside author does not hit it too.

## Reporting bugs

Please include the version of `@prisma/orm-extension-paradedb`, the versions of the `@prisma/orm-*` packages and of ParadeDB, a small reproduction, and what you expected to happen.

## Reporting security issues

**Do not file public issues for security reports.** Follow [`SECURITY.md`](./SECURITY.md).

## Discussion and questions

Open questions and design feedback go to the [Prisma Discord server](https://pris.ly/discord). Bugs and concrete feature requests go in issues.

## Code of Conduct

Participation in this project is governed by the [Code of Conduct](./CODE_OF_CONDUCT.md).
