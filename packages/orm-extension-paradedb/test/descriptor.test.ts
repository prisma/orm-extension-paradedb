import { describe, expect, it } from 'vitest';
import { paradedbExtensionDescriptor } from '../src/exports/control';

describe('paradedb control descriptor', () => {
  it('carries no contract space, so the application declares pg_search', () => {
    expect({
      id: paradedbExtensionDescriptor.id,
      contractSpace: paradedbExtensionDescriptor.contractSpace,
    }).toEqual({
      id: 'paradedb',
      contractSpace: undefined,
    });
  });
});
