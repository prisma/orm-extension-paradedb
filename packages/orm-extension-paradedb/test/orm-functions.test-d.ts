import type { QueryOperationTypesBase } from '@prisma/orm-family-sql/contract/types';
import type { OrmFunctionsOf } from '@prisma/orm-family-sql/orm-client';
import type { CodecTypes as CT } from '@prisma/orm-target-postgres/target/codec-types';
import { describe, expectTypeOf, test } from 'vitest';
import type { QueryOperationTypes } from '../src/exports/operation-types';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Mismatches<OT extends QueryOperationTypesBase> = {
  [K in keyof OT & string]: K extends keyof OrmFunctionsOf<CT, OT>
    ? OrmFunctionsOf<CT, OT>[K] extends OT[K]['impl']
      ? Equal<Parameters<OrmFunctionsOf<CT, OT>[K]>, Parameters<OT[K]['impl']>> extends true
        ? never
        : K
      : K
    : K;
}[keyof OT & string];

describe("the ORM's functions for ParadeDB's query operations", () => {
  test('keep the signatures of every operation', () => {
    expectTypeOf<Mismatches<QueryOperationTypes<CT>>>().toEqualTypeOf<never>();
  });

  test('keep the methods of the proximity chain', () => {
    expectTypeOf<
      ReturnType<OrmFunctionsOf<CT, QueryOperationTypes<CT>>['paradeDbProximity']>
    >().toHaveProperty('within');
  });
});
