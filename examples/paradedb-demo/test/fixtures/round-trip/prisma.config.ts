import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import { defineConfig, postgres18, postgresDriver } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: {
      path: './printed.prisma',
      requiredCapabilities: [...postgres18, ...postgresDriver],
    },
    extensions: [paradedb],
  }),
});
