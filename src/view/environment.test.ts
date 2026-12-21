import { describe, expect, it } from 'vitest';
import { environmentAt, seasonOf } from './environment';

describe('seasonOf', () => {
  it('reads the season the calendar says', () => {
    expect(seasonOf(new Date(2026, 0, 15))).toBe('winter'); // January
    expect(seasonOf(new Date(2026, 2, 15))).toBe('spring'); // March
    expect(seasonOf(new Date(2026, 6, 15))).toBe('summer'); // July
    expect(seasonOf(new Date(2026, 9, 15))).toBe('autumn'); // October
    expect(seasonOf(new Date(2026, 11, 15))).toBe('winter'); // December
  });
});

describe('environmentAt', () => {
  it('reads the hour the clock says', () => {
    expect(environmentAt(new Date(2026, 5, 15, 14, 30, 0)).hour).toBeCloseTo(14.5);
    expect(environmentAt(new Date(2026, 5, 15, 0, 0, 30)).hour).toBeCloseTo(30 / 3600, 6);
  });
});