import type {
  ExtractCodecTypes,
  QueryOperationNames,
  QueryOperationsNamed,
  QueryOperationTypesBase,
} from '@prisma/orm-family-sql/contract/types';
import type { OrmFunctionsOf } from '@prisma/orm-family-sql/orm-client';
import { describe, expectTypeOf, test } from 'vitest';
import type { Contract } from '../src/contract';
import type { QueryOperationTypes } from '../src/exports/operation-types';

type CT = ExtractCodecTypes<Contract>;

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Fn<F> = Extract<F, (...args: never[]) => unknown>;

type Impl<OT, K extends string> =
  QueryOperationsNamed<OT, K> extends { readonly impl: infer F } ? F : never;

type Mismatches<OT extends QueryOperationTypesBase> = {
  [K in QueryOperationNames<OT>]: OrmFunctionsOf<CT, OT>[K] extends Impl<OT, K>
    ? Equal<Parameters<Fn<OrmFunctionsOf<CT, OT>[K]>>, Parameters<Fn<Impl<OT, K>>>> extends true
      ? never
      : K
    : K;
}[QueryOperationNames<OT>];

describe("the ORM's functions for ParadeDB's query operations", () => {
  test('keep the signatures of every operation', () => {
    expectTypeOf<Mismatches<QueryOperationTypes<CT>>>().toEqualTypeOf<never>();
  });

  test('cover every operation the package declares', () => {
    expectTypeOf<QueryOperationNames<QueryOperationTypes<CT>>>().toEqualTypeOf<
      | 'paradeDbMatch'
      | 'paradeDbMatchAny'
      | 'paradeDbMatchAll'
      | 'paradeDbTerm'
      | 'paradeDbPhrase'
      | 'paradeDbFuzzy'
      | 'paradeDbBoost'
      | 'paradeDbConst'
      | 'paradeDbSlop'
      | 'paradeDbProximity'
      | 'paradeDbScore'
    >();
  });

  test('keep the methods of the proximity chain', () => {
    expectTypeOf<
      ReturnType<OrmFunctionsOf<CT, QueryOperationTypes<CT>>['paradeDbProximity']>
    >().toHaveProperty('within');
  });
});
