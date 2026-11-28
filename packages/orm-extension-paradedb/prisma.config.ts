/**
 * Prisma 8 config for the `extension-paradedb` package.
 *
 * The extension package is treated as a self-contained "project" for
 * the CLI: `prisma contract emit` writes
 * `<package>/src/contract.{json,d.ts}`; `prisma migration plan` writes
 * `<package>/migrations/<dirName>/...`. The descriptor at
 * `src/exports/control.ts` then JSON-imports those artefacts.
 *
 * Follows the contract-space package layout convention.
 *
 * @see docs/architecture docs/adrs/ADR 212 - Contract spaces.md
 */

import { definePrismaConfig } from '@prisma/cli-engine';
import { prismaContract } from '@prisma/orm-family-sql/contract-psl/provider';
import sql from '@prisma/orm-family-sql/family/control';
import {
  postgres15,
  postgresContractCapabilities,
  postgresDriver,
} from '@prisma/orm-postgres/config';
import postgresAdapter from '@prisma/orm-target-postgres/adapter/control';
import postgres from '@prisma/orm-target-postgres/target/control';
import { postgresCreateNamespace } from '@prisma/orm-target-postgres/target/types';
import { defineConfig as ormConfig } from '@prisma/orm-toolchain/cli/config-types';

export default definePrismaConfig({
  orm: ormConfig({
    family: sql,
    target: postgres,
    adapter: postgresAdapter,
    contract: {
      ...prismaContract('src/contract.prisma', {
        capabilities: postgresContractCapabilities([...postgres15, ...postgresDriver]),
        target: postgres,
        createNamespace: postgresCreateNamespace,
      }),
      typesModule: '#contract-types',
    },
    migrations: {
      dir: 'migrations',
      module: '@prisma/orm-target-postgres/target/migration',
    },
  }),
});
