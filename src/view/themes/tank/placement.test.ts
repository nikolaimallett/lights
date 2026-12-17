import { describe, expect, it } from 'vitest';
import { placeFish } from './placement';
import { SPECIES, WATER_COLUMN } from './theme';
import type { Entity, Probe } from '../../../shared/model';

function entity(id: string, source: string): Entity {
  return { id, source, name: id, kind: 'host', status: 'up', metrics: {} };
}

function many(prefix: string, source: string, count: number): Entity[] {
  return Array.from({ length: count }, (_, i) => entity(`${prefix}:e${i}`, source));
}

function manyProbed(prefix: string, source: string, probe: Probe, count: number): Entity[] {
  return Array.from({ length: count }, (_, i) => ({
    ...entity(`${prefix}:e${i}`, source),
    probe,
  }));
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

describe('depth preferences', () => {
  const column = WATER_COLUMN.bottom - WATER_COLUMN.top;

  /** The species' depth band in canvas fractions, from the theme constants. */
  function bandOf(probe: Probe) {
    const { center, spread } = SPECIES[probe].depth;
    return {
      lo: WATER_COLUMN.top + column * Math.max(0, center - spread),
      hi: WATER_COLUMN.top + column * Math.min(1, center + spread),
    };
  }

  it('rides each species inside its own depth band', () => {
    const placed = placeFish([
      ...manyProbed('angels', 'ridgeway', 'dns', 40),
      ...manyProbed('cichlids', 'ridgeway', 'tcp', 40),
      ...manyProbed('guppies', 'ridgeway', 'ping', 40),
    ]);
    for (const p of placed) {
      const { lo, hi } = bandOf(p.entity.probe ?? 'ping');
      expect(p.y).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(p.y).toBeLessThanOrEqual(hi + 1e-9);
    }
  });

  it('separates the species vertically: angelfish ride higher than cichlids', () => {
    const placed = placeFish([
      ...manyProbed('angels', 'ridgeway', 'dns', 40),
      ...manyProbed('cichlids', 'ridgeway', 'tcp', 40),
    ]);
    const meanY = (probe: Probe) => {
      const ys = placed.filter((p) => p.entity.probe === probe).map((p) => p.y);
      return ys.reduce((sum, v) => sum + v, 0) / ys.length;
    };
    expect(meanY('dns')).toBeLessThan(meanY('tcp') - 0.1);
  });

  it('reads a fish without a probe as the most basic check', () => {
    const [placed] = placeFish([entity('loner', 'ridgeway')]);
    const { lo, hi } = bandOf('ping');
    expect(placed.y).toBeGreaterThanOrEqual(lo - 1e-9);
    expect(placed.y).toBeLessThanOrEqual(hi + 1e-9);
  });
});