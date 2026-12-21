import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldFlushDebouncedImmediately } from './useDebouncedValue';

describe('useDebouncedValue', () => {
  it('flushes immediately when cleared to empty string or delayMs <= 0', () => {
    assert.equal(shouldFlushDebouncedImmediately('', 180), true);
    assert.equal(shouldFlushDebouncedImmediately('포레온', 0), true);
    assert.equal(shouldFlushDebouncedImmediately('포레온', -10), true);
  });

  it('defers non-empty updates when delayMs > 0', () => {
    assert.equal(shouldFlushDebouncedImmediately('포레온', 180), false);
    assert.equal(shouldFlushDebouncedImmediately('101동', 180), false);
  });
});
