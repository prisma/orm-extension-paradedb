#!/usr/bin/env -S node
import { Migration, MigrationCLI } from '@prisma/orm-target-postgres/target/migration';
import type { Contract as End } from '../snapshots/9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230/contract';
import endContract from '../snapshots/9dd314034115c4ff7aaca8ff62db8f54f55acc7aa0c3f2e4d55fb56bb94c0230/contract.json' with {
  type: 'json',
};
import type { Contract as Start } from '../snapshots/ed091e3f6c2113d8488b1eac15933b77684d2bec75b6522a15afd4cdc96c369e/contract';
import startContract from '../snapshots/ed091e3f6c2113d8488b1eac15933b77684d2bec75b6522a15afd4cdc96c369e/contract.json' with {
  type: 'json',
};

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [];
  }
}

MigrationCLI.run(import.meta.url, M);
