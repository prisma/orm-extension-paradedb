import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import { ifDefined } from '@prisma/orm-framework/utils/defined';
import { defineConfig, postgres18, postgresDriver } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: defineConfig({
    contract: {
      path: './contract.prisma',
      requiredCapabilities: [...postgres18, ...postgresDriver],
    },
    extensions: [paradedb],
    db: { ...ifDefined('connection', process.env['DATABASE_URL']) },
  }),
});
