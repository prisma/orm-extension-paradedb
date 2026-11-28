#!/usr/bin/env node
/**
 * Fails when the lists of `@prisma/orm-*` entrypoints in DEVELOPING.md differ from what the TypeScript files in this repository import: the published package's `src/` folder in one list (its source, without the generated `.d.ts` files, which are not published), every other file in the other. Imports of extension packages (`@prisma/orm-extension-*`) are not listed.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { publishedPackage, repositoryRoot } from './workspace.mjs';

const ORM_ENTRYPOINT = /^@prisma\/orm-(?!extension-)[a-z-]+\/.+$/;

export function ormEntrypoints(source) {
  const info = ts.preProcessFile(source, true, true);
  return info.importedFiles
    .map(({ fileName }) => fileName)
    .filter((specifier) => ORM_ENTRYPOINT.test(specifier));
}

export function listedEntrypoints(markdown, section) {
  const match = new RegExp(
    `<!-- entrypoints:${section} -->\\n([\\s\\S]*?)<!-- /entrypoints:${section} -->`,
  ).exec(markdown);
  if (match === null) return null;
  return [...match[1].matchAll(/^- `([^`]+)`$/gm)].map((line) => line[1]);
}

export function differences(section, listed, imported) {
  const listedSet = new Set(listed);
  const importedSet = new Set(imported);
  return [
    ...[...importedSet]
      .filter((entry) => !listedSet.has(entry))
      .map((entry) => `${section}: ${entry} is imported but not listed`),
    ...[...listedSet]
      .filter((entry) => !importedSet.has(entry))
      .map((entry) => `${section}: ${entry} is listed but not imported`),
  ];
}

function main() {
  const root = repositoryRoot;
  const shippedFolder = `${publishedPackage(root).directory}/src/`;
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => file.endsWith('.ts') && !file.includes('/migrations/snapshots/'));
  const imported = { shipped: new Set(), development: new Set() };
  for (const file of files) {
    const section =
      file.startsWith(shippedFolder) && !file.endsWith('.d.ts') ? 'shipped' : 'development';
    for (const entry of ormEntrypoints(readFileSync(join(root, file), 'utf8'))) {
      imported[section].add(entry);
    }
  }
  for (const entry of imported.shipped) imported.development.delete(entry);

  const markdown = readFileSync(join(root, 'DEVELOPING.md'), 'utf8');
  const problems = ['shipped', 'development'].flatMap((section) => {
    const listed = listedEntrypoints(markdown, section);
    if (listed === null) return [`DEVELOPING.md has no entrypoints:${section} list`];
    return differences(section, listed, [...imported[section]]);
  });
  for (const problem of problems) console.error(`DEVELOPING.md: ${problem}`);
  if (problems.length > 0) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
