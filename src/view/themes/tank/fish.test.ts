import { describe, expect, it } from 'vitest';
import { individualFor, postureFor, swimSpeed } from './fish';
import { SPEED } from './theme';
import type { Entity, Probe } from '../../../shared/model';

function fish(id: string, probe: Probe, trend = 0): Entity {
  return {
    id,
    source: 'ridgeway',
    name: id,
    kind: 'host',
    probe,
    status: 'up',
    metrics: { latency: 10, trend },
  };
}

describe('individualFor', () => {
  it('gives every fish the species its probe answers to', () => {
    expect(individualFor(fish('a', 'ping')).species.name).toBe('guppy');
    expect(individualFor(fish('a', 'http')).species.name).toBe('betta');
    expect(individualFor(fish('a', 'tcp')).species.name).toBe('cichlid');
    expect(individualFor(fish('a', 'dns')).species.name).toBe('angelfish');
  });

  it('reads an entity without a probe as the most basic check', () => {
    const e: Entity = { id: 'a', source: 's', name: 'a', kind: 'host', status: 'up' };
    expect(individualFor(e).species.name).toBe('guppy');
  });

  it('is stable for the same fish and varies across fish', () => {
    const a = individualFor(fish('fish-1', 'ping'));
    const again = individualFor(fish('fish-1', 'ping'));
    expect(a.tone).toEqual(again.tone);
    expect(a.scale).toBe(again.scale);
    const tones = new Set(
      Array.from({ length: 24 }, (_, i) => individualFor(fish(`f${i}`, 'ping')).tone.join(',')),
    );
    expect(tones.size).toBeGreaterThan(3);
  });

  it('does not correlate coloration with the trend channel', () => {
    const degrading = individualFor(fish('x', 'http', -0.9));
    const improving = individualFor(fish('x', 'http', 0.9));
    expect(degrading.tone).toEqual(improving.tone);
  });
});

describe('postureFor', () => {
  it('maps statuses to postures', () => {
    expect(postureFor('up')).toBe('swim');
    expect(postureFor('pending')).toBe('fry');
    expect(postureFor('maintenance')).toBe('rest');
    expect(postureFor('down')).toBe('dead');
    expect(postureFor('unknown')).toBe('veiled');
  });
});

describe('swimSpeed', () => {
  it('swims slower as the estate degrades', () => {
    const ind = individualFor(fish('s', 'tcp'));
    const improving = swimSpeed(fish('s', 'tcp', 0.5), ind);
    const steady = swimSpeed(fish('s', 'tcp', 0), ind);
    const degrading = swimSpeed(fish('s', 'tcp', -0.5), ind);
    expect(improving).toBeGreaterThan(steady);
    expect(steady).toBeGreaterThan(degrading);
  });

  it('never lets a living fish stop or teleport', () => {
    const ind = individualFor(fish('s', 'ping'));
    for (const trend of [-1, -0.5, 0, 0.5, 1]) {
      const v = swimSpeed(fish('s', 'ping', trend), ind);
      expect(v).toBeGreaterThanOrEqual(ind.species.pace * SPEED.floor - 1e-9);
      expect(v).toBeLessThanOrEqual(ind.species.pace * SPEED.ceiling + 1e-9);
    }
  });
});