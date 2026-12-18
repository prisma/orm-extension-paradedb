#!/usr/bin/env node
/**
 * Installs the packed package into a new application, as a user would, and checks what the user gets.
 *
 * Usage: node scripts/check-application.mjs <directory>
 *
 * The application is written to `<directory>`, which must not exist or be empty; CI passes a folder outside the repository. Its manifest is the one ADR 329 gives an application: the database package (`@prisma/orm-postgres`), every package it names as a peer, the packed tarball of this package, and the `prisma` CLI, each ORM package on the line a user writes for the version this repository develops against (see `userLine`). pnpm installs it from the registry with strict peer dependencies, so a peer range of this package that the application does not satisfy fails the check (see below for the exception). Then:
 *
 * - the lockfile has one copy of each ORM package;
 * - `prisma contract emit` emits a TypeScript contract that declares `pg_search` and has a `bm25` index;
 * - `tsc` typechecks a file that imports every entrypoint of this package and the emitted contract;
 * - declaration emit passes for an exported contract without this package, and for one with a `bm25` index.
 *
 * The application takes the repository's release-age settings, so it installs the versions the repository does, and its overrides of the CLI's ORM packages while they exist, because without them the CLI writes the contract in its own copy's older format (DEVELOPING.md, "The `prisma` CLI brings its own copy of the toolchain"). While they exist, the CLI's own peer dependencies cannot all be met, so the install is strict about peers only without them; a release is never built with them.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import { lockfileProblems, takesExactPin } from './check-manifests.mjs';
import { freshPackDirectory, packPackage } from './check-packed-package.mjs';
import { parseVersion } from './versions.mjs';
import { publishedPackage, readJson, readWorkspaceYaml, repositoryRoot } from './workspace.mjs';

const FACADE = '@prisma/orm-postgres';

function installedManifest(packageDirectory, name) {
  return readJson(join(packageDirectory, 'node_modules', name, 'package.json'));
}

/**
 * The line a user writes for an ORM package at `version`: the exact version on the 8.0 release candidates and on development builds, as the prisma-8 skill says; from release 8.0, a caret on a GA version and a tilde on a version below GA, as the ORM's versioning guide says.
 */
export function userLine(version) {
  if (takesExactPin(version)) return version;
  return (parseVersion(version)?.prerelease.length ?? 0) > 0 ? `~${version}` : `^${version}`;
}

export function declaresExtension(contract, name) {
  return Object.values(contract.storage?.namespaces ?? {}).some(
    (namespace) => namespace?.entries?.extension?.[name] !== undefined,
  );
}

export function applicationManifest({ extension, facade, tarball, installedVersion, devVersion }) {
  const dependencies = { [FACADE]: userLine(devVersion(FACADE)) };
  for (const [name, range] of Object.entries(facade.peerDependencies ?? {})) {
    if (facade.peerDependenciesMeta?.[name]?.optional === true) continue;
    dependencies[name] = name.startsWith('@prisma/orm-') ? userLine(devVersion(name)) : range;
  }
  dependencies[extension.name] = `file:${tarball}`;
  return {
    name: 'application',
    private: true,
    type: 'module',
    dependencies: Object.fromEntries(Object.entries(dependencies).sort()),
    devDependencies: {
      '@prisma/cli-engine': installedVersion('@prisma/cli-engine'),
      '@types/node': installedVersion('@types/node'),
      prisma: installedVersion('prisma'),
      typescript: installedVersion('typescript'),
    },
  };
}

const files = {
  'prisma.config.ts': `import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import { defineConfig } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: './prisma/contract.ts',
    output: './src/prisma',
    extensions: [paradedb],
  }),
});
`,
  'prisma/contract.ts': `import paradedb from '@prisma/orm-extension-paradedb/pack';
import { int4Column, textColumn } from '@prisma/orm-postgres/adapter/column-types';
import {
  defineContract,
  extension,
  postgres18,
  postgresDriver,
  unbound,
} from '@prisma/orm-postgres/contract-builder';

export const contract = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver], extensions: { paradedb } },
  ({ field, model }) => {
    const Item = model('Item', {
      fields: { id: field.column(int4Column).id(), description: field.column(textColumn) },
    });
    return {
      entities: [extension('pg_search', { namespace: unbound })],
      models: {
        Item: Item.sql(({ cols, constraints }) => ({
          table: 'item',
          indexes: [
            constraints.index([cols.id, cols.description], {
              type: 'bm25',
              options: { key_field: 'id' },
              name: 'item_bm25_idx',
            }),
          ],
        })),
      },
    };
  },
);
`,
  'prisma/plain.ts': `import { int4Column } from '@prisma/orm-postgres/adapter/column-types';
import { defineContract, postgres18, postgresDriver } from '@prisma/orm-postgres/contract-builder';

export const plain = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver] },
  ({ field, model }) => ({
    models: { Item: model('Item', { fields: { id: field.column(int4Column).id() } }).sql({ table: 'item' }) },
  }),
);
`,
  'src/main.ts': `import control from '@prisma/orm-extension-paradedb/control';
import type { Bm25IndexOptions } from '@prisma/orm-extension-paradedb/index-types';
import pack from '@prisma/orm-extension-paradedb/pack';
import runtime from '@prisma/orm-extension-paradedb/runtime';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './prisma/contract';
import contractJson from './prisma/contract.json' with { type: 'json' };

const options: Bm25IndexOptions = { key_field: 'id' };
export type { QueryOperationTypes } from '@prisma/orm-extension-paradedb/operation-types';
export const db = postgres({ contract: contractFromJson<Contract>(contractJson), extensions: [runtime] });
export const names = [control.id, pack.id, options.key_field];
`,
  'tsconfig.json': `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'preserve',
        moduleResolution: 'bundler',
        strict: true,
        exactOptionalPropertyTypes: true,
        resolveJsonModule: true,
        skipLibCheck: true,
        noEmit: true,
        types: ['node'],
      },
      include: ['src/**/*.ts', 'prisma/**/*.ts', 'prisma.config.ts'],
    },
    null,
    2,
  )}\n`,
  'tsconfig.declaration.json': `${JSON.stringify(
    {
      extends: './tsconfig.json',
      compilerOptions: {
        noEmit: false,
        declaration: true,
        emitDeclarationOnly: true,
        outDir: 'types',
      },
      include: ['prisma/contract.ts', 'prisma/plain.ts'],
    },
    null,
    2,
  )}\n`,
};

function run(cwd, command, args) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, output: `${result.stdout}${result.stderr}` };
}

function must(step, { status, output }) {
  if (status !== 0) throw new Error(`${step} failed:\n${output}`);
}

function main() {
  const target = process.argv[2];
  if (target === undefined) {
    console.error('Usage: node scripts/check-application.mjs <directory>');
    process.exit(2);
  }
  const directory = resolve(target);
  if (existsSync(directory) && readdirSync(directory).length > 0) {
    console.error(`${directory} is not empty.`);
    process.exit(2);
  }
  const root = repositoryRoot;
  const extension = publishedPackage(root);
  const packageDirectory = join(root, extension.directory);
  const { tarballPath } = packPackage(root, extension.directory, freshPackDirectory(root));
  const devVersion = (name) => installedManifest(packageDirectory, name).version;

  mkdirSync(join(directory, 'prisma'), { recursive: true });
  mkdirSync(join(directory, 'src'), { recursive: true });
  const manifest = applicationManifest({
    extension: extension.manifest,
    facade: installedManifest(packageDirectory, FACADE),
    tarball: tarballPath,
    installedVersion: devVersion,
    devVersion,
  });
  writeFileSync(join(directory, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const workspace = readWorkspaceYaml(root);
  const cliOverrides = Object.fromEntries(
    Object.entries(workspace.overrides ?? {}).filter(
      ([key]) => key.startsWith('prisma>') || key.includes('>@prisma/orm-'),
    ),
  );
  writeFileSync(
    join(directory, 'pnpm-workspace.yaml'),
    stringify({
      packages: ['.'],
      minimumReleaseAge: workspace.minimumReleaseAge,
      minimumReleaseAgeExclude: workspace.minimumReleaseAgeExclude,
      strictPeerDependencies: Object.keys(cliOverrides).length === 0,
      overrides: cliOverrides,
    }),
  );
  for (const [file, content] of Object.entries(files))
    writeFileSync(join(directory, file), content);

  must('pnpm install', run(directory, 'pnpm', ['install']));
  const lockfile = parse(readFileSync(join(directory, 'pnpm-lock.yaml'), 'utf8'));
  const copies = lockfileProblems(lockfile, extension.manifest.name);
  if (copies.length > 0) throw new Error(copies.join('\n'));

  must('prisma contract emit', run(directory, 'pnpm', ['exec', 'prisma', 'contract', 'emit']));
  const emitted = readJson(join(directory, 'src', 'prisma', 'contract.json'));
  const indexes = emitted.storage?.namespaces?.public?.entries?.table?.item?.indexes ?? [];
  if (!indexes.some((index) => index.type === 'bm25' && index.options?.key_field === 'id')) {
    throw new Error(`The emitted contract has no bm25 index: ${JSON.stringify(indexes)}`);
  }
  if (!declaresExtension(emitted, 'pg_search')) {
    throw new Error('The emitted contract does not declare pg_search in any namespace');
  }

  must('tsc', run(directory, 'pnpm', ['exec', 'tsc', '--project', 'tsconfig.json']));

  must(
    'declaration emit',
    run(directory, 'pnpm', ['exec', 'tsc', '--project', 'tsconfig.declaration.json']),
  );
  console.error(
    'The packed package installs into a new application, emits a contract with a bm25 index, typechecks, and emits declarations for a contract with and without this package.',
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
