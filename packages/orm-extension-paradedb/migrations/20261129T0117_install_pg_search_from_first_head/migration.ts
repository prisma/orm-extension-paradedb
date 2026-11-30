#!/usr/bin/env -S node
import { Migration, MigrationCLI } from '@prisma/orm-target-postgres/target/migration';
import type { Contract as Start } from '../snapshots/64d4b64f45a5eed5da75f456d92729b2412d5c23b7d6f01bafaa8bdb542016de/contract';
import startContract from '../snapshots/64d4b64f45a5eed5da75f456d92729b2412d5c23b7d6f01bafaa8bdb542016de/contract.json' with {
  type: 'json',
};
import type { Contract as End } from '../snapshots/6640f77ac5c9486512863eceb9d99d4f60f2d21ca29385c62c7744d901b0a3c7/contract';
import endContract from '../snapshots/6640f77ac5c9486512863eceb9d99d4f60f2d21ca29385c62c7744d901b0a3c7/contract.json' with {
  type: 'json',
};

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.createExtension({ extension: 'pg_search' })];
  }
}

MigrationCLI.run(import.meta.url, M);
