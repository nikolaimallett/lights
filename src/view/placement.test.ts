import { describe, expect, it } from 'vitest';
import { place, unitHash } from './placement';
import type { Entity } from '../shared/model';

function entity(id: string, source: string): Entity {
  return { id, source, name: id, kind: 'host', status: 'up', metrics: {} };
}

function many(prefix: string, source: string, count: number): Entity[] {
  return Array.from({ length: count }, (_, i) => entity(`${prefix}:e${i}`, source));
}

describe('unitHash', () => {
  it('is deterministic and stays in [0, 1)', () => {
    expect(unitHash('abc', 1)).toBe(unitHash('abc', 1));
    const v = unitHash('abc', 1);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });
});

describe('place', () => {
  it('is deterministic for the same entity', () => {
    const entities = [...many('ridgeway', 'ridgeway', 10), ...many('pines', 'pines', 10)];
    expect(place(entities)).toEqual(place(entities));
  });

  it('keeps lights on the canvas', () => {
    for (const { x, y } of place(many('ridgeway', 'ridgeway', 50))) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });

  it('clusters each source into its own region', () => {
    const placed = place([...many('a', 'a', 20), ...many('b', 'b', 20)]);
    const mean = (source: string) => {
      const xs = placed.filter((p) => p.entity.source === source).map((p) => p.x);
      return xs.reduce((sum, v) => sum + v, 0) / xs.length;
    };
    expect(Math.abs(mean('a') - mean('b'))).toBeGreaterThan(0.2);
  });

  it('does not move a light when the world is resynced', () => {
    const entities = many('lakeside', 'lakeside', 30);
    const before = new Map(place(entities).map((p) => [p.entity.id, p]));
    // A fresh snapshot replaces entity objects; placement must be identical.
    const resynced = entities.map((e) => ({ ...e, status: 'up' as const }));
    for (const p of place(resynced)) {
      expect(p.x).toBe(before.get(p.entity.id)!.x);
      expect(p.y).toBe(before.get(p.entity.id)!.y);
    }
  });
});