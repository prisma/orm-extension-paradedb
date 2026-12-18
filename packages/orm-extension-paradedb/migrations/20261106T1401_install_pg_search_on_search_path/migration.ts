#!/usr/bin/env -S node
import { Migration, MigrationCLI } from '@prisma/orm-target-postgres/target/migration';
import type { Contract as End } from '../snapshots/9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230/contract';
import endContract from '../snapshots/9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230/contract.json' with {
  type: 'json',
};

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createExtension({ extension: 'pg_search' }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
