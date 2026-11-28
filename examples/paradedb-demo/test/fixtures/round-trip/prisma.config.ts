// The facade's defineConfig gives a .prisma contract no extension packs, so a bm25 index in PSL would be an unregistered index type (DEVELOPING.md, "Gaps in the published packages"). This entry gives the PSL source the pack itself.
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
