#!/usr/bin/env node
/**
 * Runs the pin check that the prisma-8 skill gives an outside extension author (`references/upgrade-extension.md`, step 3 of the per-step flow), as the installed ORM packages ship it, on the published package. So CI shows that the published guidance works, and fails if the guidance stops matching this repository.
 *
 * The flow gives the check for the 8.0 release candidates. It runs here whenever the exact-pin rule applies, which includes the ORM's development builds, since every package of one build names the others at that exact version too. On a release it says so and passes; `pnpm lint:manifests` checks the ranges then.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { takesExactPin } from './check-manifests.mjs';
import { publishedPackage, repositoryRoot } from './workspace.mjs';

const SKILL_FILE = join('skills', 'prisma-8', 'references', 'upgrade-extension.md');
const SKILL_CARRIERS = ['@prisma/orm-postgres', '@prisma/orm-framework', '@prisma/orm-toolchain'];

export function pinCheckScript(markdown) {
  const step = markdown.indexOf('**Check pins.**');
  if (step === -1) return null;
  const match = /```bash\n\s*node -e '([^']+)' <to>(?: \[[^\]\n]*\])?\n\s*```/.exec(
    markdown.slice(step),
  );
  return match === null ? null : match[1];
}

function main() {
  const { directory, manifest } = publishedPackage(repositoryRoot);
  const packageDirectory = join(repositoryRoot, directory);
  const to = manifest.devDependencies?.['@prisma/orm-framework'];
  if (to === undefined || !takesExactPin(to)) {
    console.error(
      `The flow's pin check is for exact pins, and the package develops against the release ${to}; nothing to run.`,
    );
    return;
  }
  const skill = SKILL_CARRIERS.map((name) =>
    join(packageDirectory, 'node_modules', name, SKILL_FILE),
  ).find((path) => existsSync(path));
  if (skill === undefined) {
    console.error(`No installed ORM package ships ${SKILL_FILE}.`);
    process.exit(1);
  }
  const script = pinCheckScript(readFileSync(skill, 'utf8'));
  if (script === null) {
    console.error(`${skill} has no pin check in the form "node -e '…' <to>" under step 3.`);
    process.exit(1);
  }
  execFileSync(process.execPath, ['-e', script, to], { cwd: packageDirectory, stdio: 'inherit' });
  console.error(`The upgrade flow's pin check passes for ${manifest.name} at ${to}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch {
    process.exit(1);
  }
}
