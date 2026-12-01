import { normalizeSqlStorage } from '@prisma/orm-family-sql/contract/normal-form';
import {
  type ContractSignatureRecordLike,
  createAggregateContractSpace,
  resolveRecordedPath,
} from '@prisma/orm-toolchain/migration-tools/aggregate';
import { computeMigrationHash } from '@prisma/orm-toolchain/migration-tools/hash';
import { assertDescriptorSelfConsistency } from '@prisma/orm-toolchain/migration-tools/spaces';
import { describe, expect, it } from 'vitest';
import searchPathInstallOps from '../migrations/20261106T1401_install_pg_search_on_search_path/ops.json' with {
  type: 'json',
};
import firstHeadInstallOps from '../migrations/20261129T0117_install_pg_search_from_first_head/ops.json' with {
  type: 'json',
};
import {
  PARADEDB_BASELINE_MIGRATION_NAME,
  PARADEDB_FIRST_HEAD_INSTALL_MIGRATION_NAME,
  PARADEDB_INSTALL_MIGRATION_NAME,
  PARADEDB_INVARIANTS,
  PARADEDB_SEARCH_PATH_INSTALL_MIGRATION_NAME,
  PARADEDB_SEARCH_PATH_MIGRATION_NAME,
  PARADEDB_SPACE_ID,
  PARADEDB_UPGRADE_MIGRATION_NAME,
} from '../src/core/constants';
import paradedbExtensionDescriptor from '../src/exports/control';

const space = paradedbExtensionDescriptor.contractSpace!;
const headHash = space.contractJson.storage.storageHash;
const publicHeadHash = migration(PARADEDB_SEARCH_PATH_MIGRATION_NAME).metadata.from;

function migration(dirName: string) {
  const found = space.migrations.find((m) => m.dirName === dirName);
  if (found === undefined) throw new Error(`no migration ${dirName}`);
  return found;
}

const migrationSpace = createAggregateContractSpace({
  spaceId: PARADEDB_SPACE_ID,
  packages: space.migrations.map((m) => ({ ...m, dirPath: m.dirName })),
  refs: {},
  headRef: space.headRef,
  refsDir: 'refs',
  migrationsDir: '.',
  resolveContract: () => space.contractJson,
  deserializeContract: () => space.contractJson,
});

function migrationsAppliedFrom(currentSignature: ContractSignatureRecordLike | null) {
  const outcome = resolveRecordedPath({
    aggregateTargetId: space.contractJson.target,
    space: migrationSpace,
    currentSignature,
    storageNameOf: (op) => op.id,
    accessChangesOf: () => [],
  });
  return outcome.kind === 'ok'
    ? outcome.result.migrationEdges.map((edge) => edge.dirName)
    : outcome;
}

describe('paradedb extension descriptor', () => {
  it('declares the pg_search extension', () => {
    const unboundNamespace = space.contractJson.storage.namespaces['__unbound__'] as {
      readonly entries: Record<string, Record<string, unknown>>;
    };
    expect(unboundNamespace.entries).toEqual({
      extension: { pg_search: { kind: 'extension', name: 'pg_search' } },
      table: {},
    });
  });

  it('keeps the old install migration, which records the install invariant', () => {
    const baseline = migration(PARADEDB_BASELINE_MIGRATION_NAME);
    expect(baseline.metadata.from).toBeNull();
    expect(baseline.metadata.to).not.toBe(headHash);
    expect(baseline.metadata.providedInvariants).toEqual([PARADEDB_INVARIANTS.installPgSearch]);
  });

  it('moves the first head to the public head by creating the extension if missing', () => {
    const upgrade = migration(PARADEDB_UPGRADE_MIGRATION_NAME);
    expect(upgrade.metadata).toMatchObject({
      from: migration(PARADEDB_BASELINE_MIGRATION_NAME).metadata.to,
      to: publicHeadHash,
      providedInvariants: [],
    });
    expect(upgrade.ops.map((op) => [op.id, op.invariantId])).toEqual([
      ['extension.pg_search', undefined],
    ]);
  });

  it('builds a new database in one migration that records no invariant', () => {
    const install = migration(PARADEDB_INSTALL_MIGRATION_NAME);
    expect(install.metadata).toMatchObject({
      from: null,
      to: publicHeadHash,
      providedInvariants: [],
    });
    expect(install.ops.map((op) => op.id)).toEqual(['schema.public', 'extension.pg_search']);
  });

  it('moves the public head to the head with no operation, since the search path finds the extension', () => {
    const searchPath = migration(PARADEDB_SEARCH_PATH_MIGRATION_NAME);
    expect(searchPath.metadata).toMatchObject({ to: headHash, providedInvariants: [] });
    expect(searchPath.ops).toEqual([]);
  });

  it('builds a new database at the head in one migration that names no schema for the extension', () => {
    const install = migration(PARADEDB_SEARCH_PATH_INSTALL_MIGRATION_NAME);
    expect(install.metadata).toMatchObject({ from: null, to: headHash, providedInvariants: [] });
    expect(install.ops.map((op) => op.id)).toEqual(['schema.public', 'extension.pg_search']);
    expect(searchPathInstallOps.map((op) => [op.id, op.execute.map((step) => step.sql)])).toEqual([
      ['schema.public', ['CREATE SCHEMA IF NOT EXISTS "public"']],
      ['extension.pg_search', ['CREATE EXTENSION IF NOT EXISTS "pg_search"']],
    ]);
  });

  it('takes an empty database to the head through the one-step migration', () => {
    expect(migrationsAppliedFrom(null)).toEqual([PARADEDB_SEARCH_PATH_INSTALL_MIGRATION_NAME]);
  });

  it('takes a database on the first head to the head in one migration that names no schema for the extension', () => {
    const baseline = migration(PARADEDB_BASELINE_MIGRATION_NAME).metadata;
    expect(
      migrationsAppliedFrom({
        storageHash: baseline.to,
        invariants: baseline.providedInvariants,
      }),
    ).toEqual([PARADEDB_FIRST_HEAD_INSTALL_MIGRATION_NAME]);
    expect(firstHeadInstallOps.map((op) => [op.id, op.execute.map((step) => step.sql)])).toEqual([
      ['extension.pg_search', ['CREATE EXTENSION IF NOT EXISTS "pg_search"']],
    ]);
  });

  it('points the head ref at the contract and requires no invariant', () => {
    expect(space.headRef).toEqual({ hash: headHash, invariants: [] });
  });

  it("records each migration's hash of its contents", () => {
    const hashes = (hash: (m: (typeof space.migrations)[number]) => string) =>
      Object.fromEntries(space.migrations.map((m) => [m.dirName, hash(m)]));
    expect(space.migrations).toHaveLength(6);
    expect(hashes((m) => computeMigrationHash(m.metadata, m.ops))).toEqual(
      hashes((m) => m.metadata.migrationHash),
    );
  });

  it('passes the self-consistency check', () => {
    expect(() =>
      assertDescriptorSelfConsistency({
        extensionId: PARADEDB_SPACE_ID,
        contractJson: space.contractJson,
        headRefHash: space.headRef.hash,
        normalizeStorage: normalizeSqlStorage,
      }),
    ).not.toThrow();
  });
});
