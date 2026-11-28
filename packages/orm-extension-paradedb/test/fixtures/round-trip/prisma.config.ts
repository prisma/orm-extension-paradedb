import { definePrismaConfig } from '@prisma/cli-engine';
import { defineConfig, postgres15, postgresDriver } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: {
      path: './printed.prisma',
      requiredCapabilities: [...postgres15, ...postgresDriver],
    },
  }),
});
