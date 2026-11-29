#!/usr/bin/env -S node
import { Migration, MigrationCLI } from '@prisma/orm-target-postgres/target/migration';
import type { Contract as Start } from '../snapshots/0c0734babd6eeb868fee1f281ca96963022475611560e9f170f465daa35f8599/contract';
import startContract from '../snapshots/0c0734babd6eeb868fee1f281ca96963022475611560e9f170f465daa35f8599/contract.json' with {
  type: 'json',
};
import type { Contract as End } from '../snapshots/5abfbfd255aa419ec9eecc2b420820f4f68a07c92a9901a87240b3ab2c9ee0e8/contract';
import endContract from '../snapshots/5abfbfd255aa419ec9eecc2b420820f4f68a07c92a9901a87240b3ab2c9ee0e8/contract.json' with {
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
