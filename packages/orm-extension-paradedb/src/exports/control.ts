import type { SqlControlExtensionDescriptor } from '@prisma/orm-family-sql/family/control';
import { paradedbPackMeta, paradedbQueryOperations } from '../core/descriptor-meta';

const paradedbExtensionDescriptor: SqlControlExtensionDescriptor<'postgres'> = {
  ...paradedbPackMeta,
  queryOperations: () => paradedbQueryOperations(),
  create: () => ({
    familyId: 'sql' as const,
    targetId: 'postgres' as const,
  }),
};

export { paradedbExtensionDescriptor, paradedbPackMeta };
export default paradedbExtensionDescriptor;
