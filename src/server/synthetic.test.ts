import { describe, expect, it } from 'vitest';
import { createSyntheticEstate, mulberry32 } from './synthetic';

describe('mulberry32', () => {
  it('is deterministic and stays in [0, 1)', () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('createSyntheticEstate', () => {
  it('is deterministic for a seed', () => {
    const a = createSyntheticEstate({ seed: 42 });
    const b = createSyntheticEstate({ seed: 42 });
    for (let i = 0; i < 50; i++) {
      a.step(i * 2000);
      b.step(i * 2000);
    }
    expect(a.snapshot(0)).toEqual(b.snapshot(0));
  });

  it('produces different estates for different seeds', () => {
    const a = createSyntheticEstate({ seed: 1 });
    const b = createSyntheticEstate({ seed: 2 });
    expect(a.snapshot(0)).not.toEqual(b.snapshot(0));
  });

  it('spreads a 200-light estate across four district sources', () => {
    const estate = createSyntheticEstate({ seed: 7 });
    const { entities } = estate.snapshot(0);
    expect(estate.sources).toHaveLength(4);
    expect(entities).toHaveLength(200);
    expect(new Set(entities.map((e) => e.id)).size).toBe(200);
    for (const source of estate.sources) {
      expect(entities.filter((e) => e.source === source.id).length).toBeGreaterThan(0);
    }
  });

  it('honours a custom size', () => {
    const estate = createSyntheticEstate({ seed: 7, size: 37 });
    expect(estate.snapshot(0).entities).toHaveLength(37);
  });

  it('assigns every entity a probe, spread across species', () => {
    const estate = createSyntheticEstate({ seed: 11 });
    const { entities } = estate.snapshot(0);
    expect(entities.every((e) => e.probe !== undefined)).toBe(true);
    expect(new Set(entities.map((e) => e.probe)).size).toBe(4);
  });

  it('carries a bounded, drifting trend on every entity', () => {
    const estate = createSyntheticEstate({ seed: 5, size: 40 });
    expect(estate.snapshot(0).entities.every((e) => e.metrics?.trend === 0)).toBe(true);
    for (let tick = 1; tick <= 30; tick++) estate.step(tick * 2000);
    const trends = estate.snapshot(0).entities.map((e) => e.metrics?.trend ?? 0);
    for (const trend of trends) {
      expect(trend).toBeGreaterThanOrEqual(-1);
      expect(trend).toBeLessThanOrEqual(1);
    }
    expect(new Set(trends).size).toBeGreaterThan(1);
  });

  it('keeps every transition honest over many ticks', () => {
    const estate = createSyntheticEstate({ seed: 99, size: 120 });
    let previous = estate.snapshot(0).entities;
    let transitions = 0;
    for (let tick = 1; tick <= 400; tick++) {
      const at = tick * 2000;
      const events = estate.step(at);
      transitions += events.length;
      const current = estate.snapshot(at).entities;
      const byId = new Map(previous.map((e) => [e.id, e]));
      for (const event of events) {
        const was = byId.get(event.entityId);
        expect(was).toBeDefined();
        expect(event.from).toBe(was!.status);
        expect(event.to).not.toBe(event.from);
        expect(event.at).toBe(at);
      }
      for (const entity of current) {
        const changed = events.find((e) => e.entityId === entity.id);
        expect(entity.status).toBe(changed ? changed.to : byId.get(entity.id)!.status);
        expect(entity.metrics!.latencyMs).toBeGreaterThan(0);
      }
      previous = current;
    }
    expect(transitions).toBeGreaterThan(0);
  });
});

describe('synthetic traffic', () => {
  it('observes traffic on every kind', () => {
    const estate = createSyntheticEstate({ seed: 3 });
    expect(Object.keys(estate.traffic().counts).sort()).toEqual(['broadcast', 'tcp', 'udp']);
  });

  it('is deterministic for a seed', () => {
    const a = createSyntheticEstate({ seed: 42 });
    const b = createSyntheticEstate({ seed: 42 });
    for (let i = 0; i < 30; i++) {
      a.step(i * 2000);
      b.step(i * 2000);
    }
    expect(a.traffic()).toEqual(b.traffic());
  });

  it('keeps every count a non-negative whole number', () => {
    const estate = createSyntheticEstate({ seed: 17 });
    for (let tick = 1; tick <= 200; tick++) {
      estate.step(tick * 2000);
      for (const count of Object.values(estate.traffic().counts)) {
        expect(Number.isInteger(count)).toBe(true);
        expect(count).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('rides the snapshot', () => {
    const estate = createSyntheticEstate({ seed: 21 });
    expect(estate.snapshot(0).traffic).toEqual(estate.traffic());
  });
});