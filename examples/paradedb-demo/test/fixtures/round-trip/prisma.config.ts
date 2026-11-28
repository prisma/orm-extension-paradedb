// The facade's defineConfig does not pass its extensions to the .prisma contract source, so a bm25 index in PSL is an unregistered index type there (DEVELOPING.md, "A Prisma schema contract cannot use the `bm25` index type through the config"). This entry gives the PSL source the pack itself. Use the facade's config once test/psl-round-trip.test.ts shows the gap is closed.
import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import paradedbPack from '@prisma/orm-extension-paradedb/pack';
import { prismaContract } from '@prisma/orm-family-sql/contract-psl/provider';
import {
  defineConfig,
  postgres18,
  postgresContractCapabilities,
  postgresDriver,
} from '@prisma/orm-postgres/config';
import postgresPack from '@prisma/orm-target-postgres/target/pack';
import { postgresCreateNamespace } from '@prisma/orm-target-postgres/target/types';

export default definePrismaConfig({
  orm: defineConfig({
    contract: prismaContract('./printed.prisma', {
      target: postgresPack,
      createNamespace: postgresCreateNamespace,
      capabilities: postgresContractCapabilities([...postgres18, ...postgresDriver]),
      composedExtensionPackRefs: [paradedbPack],
    }),
    extensions: [paradedb],
  }),
});
