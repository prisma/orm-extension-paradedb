import { definePrismaConfig } from '@prisma/cli-engine';
import { defineConfig as ormConfig, postgres15, postgresDriver } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: ormConfig({
    contract: {
      path: 'src/contract.prisma',
      requiredCapabilities: [...postgres15, ...postgresDriver],
    },
    migrations: { dir: 'migrations' },
  }),
});
