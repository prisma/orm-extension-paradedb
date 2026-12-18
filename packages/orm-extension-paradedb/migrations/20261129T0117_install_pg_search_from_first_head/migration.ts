#!/usr/bin/env -S node
import { Migration, MigrationCLI } from '@prisma/orm-target-postgres/target/migration';
import type { Contract as End } from '../snapshots/9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230/contract';
import endContract from '../snapshots/9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230/contract.json' with {
  type: 'json',
};
import type { Contract as Start } from '../snapshots/64d4b64f45a5eed5da75f456d92729b2412d5c23b7d6f01bafaa8bdb542016de/contract';
import startContract from '../snapshots/64d4b64f45a5eed5da75f456d92729b2412d5c23b7d6f01bafaa8bdb542016de/contract.json' with {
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
