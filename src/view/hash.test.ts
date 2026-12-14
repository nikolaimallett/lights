import { describe, expect, it } from 'vitest';
import { unitHash } from './hash';

describe('unitHash', () => {
  it('is deterministic and stays in [0, 1)', () => {
    expect(unitHash('abc', 1)).toBe(unitHash('abc', 1));
    const v = unitHash('abc', 1);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });
});