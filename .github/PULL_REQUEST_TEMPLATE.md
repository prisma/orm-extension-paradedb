<!--
Thanks for contributing to the ParadeDB extension for Prisma ORM!

Before you submit:
- Have you read CONTRIBUTING.md?
- For substantive changes, did you open an issue first to discuss the direction?
- Have you signed off all commits with `git commit -s`? (DCO is required.)
-->

## Linked issue

<!-- Link the GitHub issue this PR addresses, e.g. "Fixes #123" or "Refs #123". If the change is small enough that no issue exists, put: "n/a — small change". -->

## Summary

<!-- One or two sentences focused on *why* the change exists, not file-by-file *what*. -->

## Testing performed

<!-- List the checks you ran. Examples:
     - `pnpm build && pnpm typecheck && pnpm lint && pnpm test`
     - `pnpm test:database` against `docker compose up -d --wait` in examples/paradedb-demo (because the change touches the migrations or the SQL the operations render)
     - `pnpm fixtures:check` (because the change touches the contract or the migrations) -->

## Upgrade notes

<!-- What an application using this package must change, if anything: a new peer version of the @prisma/orm-* packages, a change to the extensions their contract must declare, a renamed operation. Also add a line under `Unreleased` in CHANGELOG.md. If nothing changes for an application, write "n/a". -->

## Checklist

- [ ] All commits are signed off (`git commit -s`) per the [DCO](../CONTRIBUTING.md#developer-certificate-of-origin-dco). The DCO status check will block merge if any commit is missing a `Signed-off-by:` trailer.
- [ ] Tests are updated (or `n/a` if the change is doc-only / refactor with no behavioural delta).
- [ ] For a bug fix: I searched for the same bug elsewhere and fixed every occurrence (or `n/a` if this is not a bug fix).
- [ ] The **Upgrade notes** section above is filled in.

## Notes for the reviewer

<!-- Anything you'd like the reviewer to focus on, alternative approaches you considered, follow-ups intentionally deferred, etc. Optional. -->
