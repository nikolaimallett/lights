import { describe, expect, it } from 'vitest';
import { kelpSpots, rockSpots, shelterFor } from './shelter';
import { SUBSTRATE } from './theme';
import type { Entity } from '../../../shared/model';

function fish(id: string): Entity {
  return { id, source: 'r', name: id, kind: 'host', status: 'maintenance', metrics: {} };
}

describe('shelterFor', () => {
  it('is seeded and stable', () => {
    const a = shelterFor(fish('a'), 300, 500, 1200, 800);
    const b = shelterFor(fish('a'), 300, 500, 1200, 800);
    expect(a).toEqual(b);
  });

  it('stays inside the tank, above the gravel', () => {
    for (let i = 0; i < 40; i++) {
      const spot = shelterFor(fish(`f${i}`), i * 30, 400, 1200, 800);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.x).toBeLessThanOrEqual(1200);
      expect(spot.y).toBeLessThan(SUBSTRATE.top * 800);
    }
  });

  it('settles beside the flora, not in mid-water', () => {
    const spot = shelterFor(fish('a'), 300, 300, 1200, 800);
    const floraX = [...kelpSpots(1200, 800), ...rockSpots(1200)].map((f) => f.x);
    const nearest = Math.min(...floraX.map((fx) => Math.abs(fx - spot.x)));
    expect(nearest).toBeLessThan(40);
    // The flora sits low in the tank, and so does the shelter.
    expect(spot.y).toBeGreaterThan(0.5 * 800);
  });

  it('varies across fish so they do not stack', () => {
    const spots = new Set(
      Array.from({ length: 24 }, (_, i) => {
        const s = shelterFor(fish(`f${i}`), 600, 500, 1200, 800);
        return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
      }),
    );
    expect(spots.size).toBeGreaterThan(3);
  });
});