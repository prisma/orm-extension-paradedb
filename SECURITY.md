# Security policy

## Reporting a vulnerability

**Please report security issues privately. Do not open a public GitHub issue.**

Use GitHub's **[Private vulnerability reporting](https://github.com/prisma/orm-extension-paradedb/security/advisories/new)** form on this repository to send a confidential report. It routes the report to the maintainers and lets us agree a fix and its disclosure with you in a private thread.

If you cannot use the form, email `security@prisma.io`. Reports sent there go into the same process.

When reporting, please include:

- The version of `@prisma/orm-extension-paradedb`, and the versions of the `@prisma/orm-*` packages beside it.
- A reproduction or proof of concept, where possible.
- Your assessment of severity and impact.
- Any disclosure timeline you are working under.

A vulnerability in Prisma ORM itself, not in this extension, belongs in [the ORM repository's security policy](https://github.com/prisma/orm/security/policy).

## What to expect from us

- **Acknowledgement within 5 business days.** It confirms that we have the report and that someone owns it. It may not yet contain a fix or a full assessment.
- **Coordinated disclosure.** Once we agree on the impact, we agree a fix, a release and a disclosure date with you.
- **Credit.** With your permission, we credit you in the advisory and the release notes.

## Scope

In scope: the published package `@prisma/orm-extension-paradedb`.

Out of scope:

- The demo app under `examples/`. It is not published and is not meant for production use.
- Bugs in dependencies that do not affect this package. Please report those to their maintainers.
- ParadeDB's `pg_search` itself. Please report those to [ParadeDB](https://github.com/paradedb/paradedb/security).
- Vulnerabilities that need an attacker to already have shell access to the developer's or operator's machine.

## Supported versions

Only the latest published version receives security fixes. A fix lands in a new version, and older versions are not patched.

## Public advisories

When a fix is released, its advisory is published through [GitHub Security Advisories](https://github.com/prisma/orm-extension-paradedb/security/advisories) and may be assigned a CVE.
