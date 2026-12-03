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
| Type errors, including every emitted `contract.d.ts` without `skipLibCheck` | `pnpm typecheck` |
| Lint and formatting, including imports of the ORM repository's private packages | `pnpm lint` (`pnpm lint:fix` fixes what it can) |
| Unit tests | `pnpm test` |
| Unit tests with coverage and its threshold | `pnpm coverage` |
| Tests against a ParadeDB server | `pnpm test:database` (see below) |
| Committed contracts and migrations match their sources | `pnpm fixtures:check` |
| The packed tarball installs for an application | `pnpm check:publish-deps` |
| A new application installs the tarball, emits a contract with a BM25 index, typechecks, and builds type declarations for a contract with and without this package | `pnpm check:application <empty folder>` |
| Package manifests, the lockfile and the `prisma` CLI overrides | `pnpm lint:manifests` |
| The `prisma-8` skill's own pin check, as an outside author runs it | `pnpm lint:upgrade-flow` |
| `DEVELOPING.md` lists every ORM entrypoint imported | `pnpm lint:entrypoints` |
| Markdown links | `pnpm lint:doc-links` |
| Workflow triggers | `pnpm lint:workflows` |
| The tests of `scripts/` | `pnpm test:scripts` |

The unit tests, the contract check and the packed-tarball check load the built package, so run `pnpm build` first. CI runs every check on each pull request.

Before opening a pull request:

```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test
```

### Tests against a ParadeDB server

The package's journey through the `prisma` CLI (`packages/orm-extension-paradedb/test/database/`) and the demo's BM25 searches (`examples/paradedb-demo/test/database/`) run against a ParadeDB server. `docker-compose.yaml` at the repository root pins the image by digest, and CI starts the same one. Each journey test creates a database of its own and drops it afterwards; the demo creates one database for its run, initialises and seeds it, and drops it at the end.

```bash
docker compose up --detach --wait
PARADEDB_URL=postgres://postgres:postgres@localhost:5434/postgres pnpm test:database
docker compose down --volumes
```

Without `PARADEDB_URL`, or without a server, these tests fail with a message that says how to start one. They never skip.

### The demo against a real database

To run the demo yourself:

```bash
cd examples/paradedb-demo
cp .env.example .env
pnpm docker:up
pnpm db:init
pnpm seed
pnpm start -- match 'headphones'
pnpm docker:down
```

### The extension's contract and migrations

The extension ships a contract and migrations of its own, which install `pg_search` in the application's database. After you change `packages/orm-extension-paradedb/src/contract.prisma`, run `pnpm build:contract-space` in that package and commit the files it writes. [`DEVELOPING.md`](./DEVELOPING.md#the-contract-space) says more. `pnpm fixtures:emit` re-emits the package's contract, its head migrations and the demo's contract; `pnpm fixtures:check` does the same and fails when anything changed.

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

A maintainer in `@prisma/ORM-TS-Maintain`, whom `CODEOWNERS` asks for review, approves each pull request. The check named `CI` must pass: it passes only when every job in `.github/workflows/ci.yml` does.

Some conventions that save review rounds:

- **One logical change per pull request.**
- **Conventional commit titles**, such as `feat: add the pdb.snippet function` or `fix: …`. Common prefixes are `feat`, `fix`, `chore`, `docs`, `refactor` and `test`.
- **Tests in the same pull request** as the change in behaviour.
- **Fix the cause everywhere it occurs**, not only the place the issue reports. Say in the description where you looked.
- **A user-visible change gets a line** under `Unreleased` in [`CHANGELOG.md`](./CHANGELOG.md).

## Upgrading to a new Prisma ORM release

This repository is an outside extension of Prisma ORM: it gets the `@prisma/orm-*` packages from npm, as any extension author does. To move to a new ORM release, follow the extension-upgrade flow of the `prisma-8` agent skill, which ships inside the installed ORM packages. Run `pnpm exec prisma skills sync` to copy the skill into your agent's skill folder, then ask the agent to upgrade the extension, or follow [`references/upgrade-extension.md`](https://github.com/prisma/orm/blob/main/skills/prisma-8/references/upgrade-extension.md) by hand.

In short, for each step from the installed release to the new one:

1. Set every `@prisma/orm-*` entry under `peerDependencies` and `devDependencies` in `packages/orm-extension-paradedb/package.json`, and every one in `examples/paradedb-demo/package.json`, to the new version. Until release 8.0 that is one exact release candidate (`8.0.0-rc.N`). From release 8.0, the ranges the flow gives.
2. Move the `prisma` CLI in `pnpm-workspace.yaml` to the version that depends on the same `@prisma/orm-toolchain`. If such a version exists, delete the `overrides` there. If none does yet, set each override to exactly the new version ([`DEVELOPING.md`](./DEVELOPING.md#the-prisma-cli-brings-its-own-copy-of-the-toolchain) says why).
3. Run `pnpm install`.
4. In `packages/orm-extension-paradedb`, run the pin check in step 3 of the extension flow and apply the step's extension upgrade instructions. The pin check is for the extension only; it fails on the demo by design. Then run `pnpm build`: the demo loads the built extension, and an extension built before the upgrade can fail to load in the new release. Then apply the skill's application flow (`references/upgrade-app.md`) to the demo, which is an application. When a step changes storage hashes (the hashes in the migrations and `migrations/refs/head.json`), delete the demo's migration folders under `migrations/paradedb/` before `prisma contract emit`, which writes them again from the rebuilt extension. Then run the checks above.
5. Commit the step on its own, as `chore: upgrade @prisma/orm-* to <version>`.

If the flow gets something wrong for this repository, fix the flow in the ORM repository, so that the next outside author does not hit it too.

## Making a release

A release is a pull request that raises the package's `version`. When it merges, the `Publish` workflow (`.github/workflows/publish.yml`) publishes that version to npm, tags the commit `v<version>`, and creates a GitHub release. A release, and its dry run, need no workflow started by hand; only some repairs of a publish that failed part-way do.

1. Choose the version. Until Prisma ORM 8.0 it is the ORM release candidate the peers name, such as `8.0.0-rc.28`, because every Prisma package on the release candidates shares one version and an application lists them all at it. So there is one release per ORM release candidate, and no fix between two. From release 8.0 it takes the major and minor of the first Prisma ORM release it works with, and the package's own level suffix (`ea`, `preview` or `rc`) while the package is below Generally Available: `8.0.1-ea.0` is the first for release 8.0, and a fix raises the counter, as in `8.0.1-ea.1`. The [Prisma ORM's versioning page](https://github.com/prisma/orm/blob/main/docs/oss/versioning.md#for-extension-authors) explains the numbers.
2. In one pull request, set `version` in `packages/orm-extension-paradedb/package.json`, and in [`CHANGELOG.md`](./CHANGELOG.md) move the entries under `Unreleased` to a new heading `## <version>` below it.
3. Two runs check that pull request before it merges. CI's `Release Checks` job makes every refusal the publish can make before it publishes, inside the required `CI` check, so a refusal blocks the merge. Two checks can only happen in the real publish: that it runs from `main`, and that npm shows the version's provenance afterwards. The `Publish` workflow itself also runs, as a dry run of the merge (see [Dry runs](#dry-runs)). Each refusal is its own error annotation in the run, and says what to change. The refusals:
   - The plan refuses to release a version that is neither a plain version nor `<version>-<ea|preview|rc>.<n>`. It also refuses a version below GA in a major that already has a GA version (see the dist-tag below).
   - The changelog must have a section for the version.
   - The version must not be published already, and must sort above every version npm has apart from development builds. The old development builds such as `8.0.0-rc.9-dev.13` sort above every later release candidate, so they are left out of the order.
   - No `@prisma/orm-*` entry may name a development build, and `pnpm-workspace.yaml` may not override the `prisma` CLI's dependencies.
   - Before release 8.0 the version must equal the release candidate its peers name. Only a release checks this, so a pull request that moves the peers without releasing passes.
   - `pnpm publish --dry-run` must accept the tarball, and npm must be new enough for trusted publishing.
4. Merge it. The workflow runs every check from `ci.yml` on the merged commit, packs and checks the tarball, publishes that tarball, checks that npm shows its provenance, and then tags the commit and creates the GitHub release.

### The first release

Until the first release, `main` holds the version `0.0.0-unreleased`, which is never released: a pull request that keeps it releases nothing, and its `Release Checks` and the `Publish` dry run have nothing to check.

The first release does not wait for Prisma release 8.0. Make it as soon as there is an ORM release candidate that contains what the source needs and a `prisma` CLI release that depends on that release candidate's toolchain. Every release needs both, not only the first: the publish refuses the CLI overrides, and they can go only when such a CLI release exists. The pull request is an ordinary release. It moves every `@prisma/orm-*` entry to that release candidate, one exact version, with the upgrade flow above; moves the `prisma` CLI to the matching release and deletes the CLI overrides; changes the version to that release candidate's version, such as `8.0.0-rc.28`; and moves the changelog's `Unreleased` entries under its heading. Its `Release Checks` and `Publish` dry run must pass, and its merge publishes. Each later release candidate gets its own release the same way, and release 8.0 gets `8.0.1-ea.0`, with peers `^8.0.1`.

Once the first release is on npm, retire what the Prisma ORM repository published under this name: `8.0.0-rc.1` to `8.0.0-rc.25`, `0.16.0` and `0.17.0`, and their development builds. Mark them as deprecated (the development builds need their own range: a build such as `8.0.0-rc.9-dev.13` sorts above every later release candidate), and remove the `dev` dist-tag, which points at an old development build. `npm deprecate` matches development builds, so check any change to a range with `semver.satisfies` and `includePrerelease` first: a range such as `<8.0.0` would also deprecate this repository's own releases.

```bash
npm deprecate "@prisma/orm-extension-paradedb@>=8.0.0-rc.0 <=8.0.0-rc.25" "This release candidate is no longer maintained. The ParadeDB extension is now published from https://github.com/prisma/orm-extension-paradedb; see its release notes for what to install."
npm deprecate "@prisma/orm-extension-paradedb@>=8.0.0-rc.1-dev.0 <8.0.0" "This development build is no longer maintained. The ParadeDB extension is now published from https://github.com/prisma/orm-extension-paradedb; see its release notes for what to install."
npm deprecate "@prisma/orm-extension-paradedb@>=0.16.0-0 <=0.16.0 || >=0.17.0-0 <=0.17.0" "This version is no longer maintained. The ParadeDB extension is now published from https://github.com/prisma/orm-extension-paradedb; see its release notes for what to install."
npm dist-tag rm @prisma/orm-extension-paradedb dev
```

### The dist-tag

The workflow picks the npm dist-tag from the version, by the ORM's rules: `latest` for a GA version, and for a version below GA while the package has never had a GA version. After that, a version below GA goes under its level's tag (`ea`, `preview` or `rc`), so that a plain install keeps giving the last GA version. The `0.x` versions on npm do not count as GA. Within a major that already has a GA version, the workflow refuses a version below GA, because users on a caret range would silently stop getting updates. A version below GA is marked as a pre-release on GitHub. `scripts/release.mjs` holds these decisions, and its tests show each case.

### Dry runs

A pull request that changes the package's `package.json` starts the `Publish` workflow as a dry run of the push its merge would cause. When the pull request releases a version, the dry run runs every check from `ci.yml`, packs and checks the tarball, runs `pnpm publish --dry-run` on it, checks npm's version, and uploads the tarball as the publish job would receive it. It publishes, tags and releases nothing: the publish and release jobs never run on a pull request. A refusal of the version itself (its form, a version below GA in a major that has a GA version, or `0.0.0-unreleased`) fails the plan step, and nothing further runs. Any other refusal still lets the dry run show what would be published, then fails it with one error annotation per refusal. A pull request that releases nothing gets a passing plan and nothing else.

A dry run can also be started by hand from any branch, to check the machinery without a release pull request: `gh workflow run publish.yml --ref <branch> -f dry-run=true`, or **Run workflow** on the Actions tab, where dry run is on by default. Started from a branch that holds `0.0.0-unreleased`, it refuses at its first step, because that version is never released.

A dry run does not exercise trusted publishing, provenance, or the tag and GitHub release: npm's dry run neither asks GitHub for the identity nor signs anything. The real publish is the first to use them. The pack job and the publish job therefore refuse an npm older than 11.5.1, which trusted publishing needs, and after publishing fails when npm does not show a provenance statement for the version.

### When a publish fails part-way

- **Before npm has the version:** fix the cause in a pull request that also raises the version's counter (for example `8.0.1-ea.0` to `8.0.1-ea.1`; before release 8.0 the version cannot change, so take the other route) and renames its changelog section to match. Its merge publishes the new version. Or fix the cause on `main` without raising the version, then run the workflow by hand from `main` with dry run off.
- **npm has the version, but the tag or GitHub release is missing:** open the failed run and use **Re-run failed jobs**. Only the `Tag and GitHub release` job runs again; it creates the release, or brings an existing one's notes and pre-release flag up to date. A new dispatch would refuse, because npm already has the version.

A real publish runs only from `main`. The workflow refuses any other branch, and so does GitHub: only the publish job holds the npm publishing identity, and it runs in the `npm-publish` environment, which only `main` may use and which npm's trusted publisher names ([`DEVELOPING.md`](./DEVELOPING.md#publishing)).

## The nightly runs against newer Prisma releases

Each night, the workflow `.github/workflows/compat-dev.yml` makes three runs:

- **Against the dev packages.** It installs the newest `@prisma/orm-*` packages under npm's `dev` tag, which the ORM publishes from every push to its `main`, in place of the versions this repository declares, and points the `prisma` CLI's own copy of the toolchain at them too. Then it builds, typechecks, runs the unit and database tests, re-emits the contracts and migrations and fails on any difference (`pnpm fixtures:check`), and installs the packed package into a new application (`pnpm check:application`). A failure opens an issue labelled `compat-dev`, or comments on the one already open. Find out whether the ORM broke something this package relies on, which belongs in an issue on the ORM repository, or whether this package has to change before it moves to the next ORM release.
- **As an application installs it.** It installs the ORM's newest release under `latest` (before release 8.0, the newest release candidate), the newest `prisma` CLI, and no overrides, then runs `pnpm check:application` and the demo's database tests. A failure opens or updates an issue labelled `compat-application`. Before release 8.0 this run fails until a release candidate contains what the source needs, which is the sign to move onto it. From release 8.0 a failure means an ORM or CLI release broke applications that use this package.
- **Whether a release is due.** It reads the package's version under npm's `latest` tag, the ORM's newest release under `latest`, and the toolchain the `prisma` CLI under `latest` depends on. It fails when the CLI is built on an ORM release newer than every one the published version's `@prisma/orm-framework` peer accepts, because a release built on the CLI's release is then both needed and possible. While the CLI is not built on a newer release, it passes and says so in its log. It also fails when it cannot tell which release the CLI is built on. A failure opens or updates an issue labelled `compat-published`. Before release 8.0 every new release candidate the CLI is built on makes it fail, because each version pins one: move onto that release candidate with the upgrade flow and release it. Before the first release it compares the last version the Prisma ORM repository published, `8.0.0-rc.25`.

Close an issue when its run passes again. Run all three by hand with `gh workflow run compat-dev.yml`; `-f plant-failure=true` fails the dev run on purpose, to check that the failure reaches an issue.

GitHub turns off a scheduled workflow in a public repository after 60 days with no activity, and says so only on the Actions tab. If the repository has had no commits for about two months, open the workflow on the Actions tab and choose **Enable workflow**, or run `gh workflow enable compat-dev.yml`.

## Reporting bugs

Please include the version of `@prisma/orm-extension-paradedb`, the versions of the `@prisma/orm-*` packages and of ParadeDB, a small reproduction, and what you expected to happen.

## Reporting security issues

**Do not file public issues for security reports.** Follow [`SECURITY.md`](./SECURITY.md).

## Discussion and questions

Open questions and design feedback go to the [Prisma Discord server](https://pris.ly/discord). Bugs and concrete feature requests go in issues.

## Code of Conduct

Participation in this project is governed by the [Code of Conduct](./CODE_OF_CONDUCT.md).
