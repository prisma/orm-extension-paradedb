import 'dotenv/config';
import { definePrismaConfig } from '@prisma/cli-engine';
import paradedb from '@prisma/orm-extension-paradedb/control';
import { ifDefined } from '@prisma/orm-framework/utils/defined';
import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';

export default definePrismaConfig({
  orm: ormConfig({
    contract: './prisma/contract.ts',
    output: './src/prisma',
    extensions: [paradedb],
    db: { ...ifDefined('connection', process.env['DATABASE_URL']) },
  }),
});
