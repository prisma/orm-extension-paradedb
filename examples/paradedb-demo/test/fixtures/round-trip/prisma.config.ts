import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import { defineConfig } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: './printed.prisma',
    extensions: [paradedb],
  }),
});
