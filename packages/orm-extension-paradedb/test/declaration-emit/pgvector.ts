import pgvector from '@prisma/orm-extension-pgvector/pack';
import { defineContract, postgres18, postgresDriver } from '@prisma/orm-postgres/contract-builder';

export const vectors = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver], extensions: { pgvector } },
  ({ field, model, gen, type }) => {
    const Item = model('Item', {
      fields: { id: field.column(type.Char(36)).id().onCreate(gen.uuid()) },
    });
    return { models: { Item: Item.sql({ table: 'item' }) } };
  },
);
