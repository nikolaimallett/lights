import { describe, expect, it } from 'vitest';
import { placeFish } from './placement';
import { WATER_COLUMN } from './theme';
import type { Entity } from '../../../shared/model';

function entity(id: string, source: string): Entity {
  return { id, source, name: id, kind: 'host', status: 'up', metrics: {} };
}

function many(prefix: string, source: string, count: number): Entity[] {
  return Array.from({ length: count }, (_, i) => entity(`${prefix}:e${i}`, source));
}

describe('placeFish', () => {
  it('is deterministic for the same entity', () => {
    const entities = [...many('ridgeway', 'ridgeway', 10), ...many('pines', 'pines', 10)];
    expect(placeFish(entities)).toEqual(placeFish(entities));
  });

  it('keeps fish inside the water column', () => {
    for (const { x, y } of placeFish(many('ridgeway', 'ridgeway', 50))) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(WATER_COLUMN.top);
      expect(y).toBeLessThanOrEqual(WATER_COLUMN.bottom);
    }
  });

  it('clusters each source into its own region', () => {
    const placed = placeFish([...many('a', 'a', 20), ...many('b', 'b', 20)]);
    const mean = (source: string) => {
      const xs = placed.filter((p) => p.entity.source === source).map((p) => p.x);
      return xs.reduce((sum, v) => sum + v, 0) / xs.length;
    };
    expect(Math.abs(mean('a') - mean('b'))).toBeGreaterThan(0.2);
  });

  it('does not move a fish when the world is resynced', () => {
    const entities = many('lakeside', 'lakeside', 30);
    const before = new Map(placeFish(entities).map((p) => [p.entity.id, p]));
    // A fresh snapshot replaces entity objects; placement must be identical.
    const resynced = entities.map((e) => ({ ...e, status: 'up' as const }));
    for (const p of placeFish(resynced)) {
      expect(p.x).toBe(before.get(p.entity.id)!.x);
      expect(p.y).toBe(before.get(p.entity.id)!.y);
    }
  });
});