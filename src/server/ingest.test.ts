import { describe, expect, it } from 'vitest';
import { createWorld, type Adapter } from './ingest';
import { createSyntheticEstate, syntheticAdapter } from './synthetic';
import type { Entity, Status } from '../shared/model';

function entity(id: string, source: string, status: Status): Entity {
  return { id, source, name: id, kind: 'host', status };
}

/** An adapter whose set the test swaps at will. */
function swappable() {
  let entities: Entity[] = [];
  let refreshes = 0;
  const adapter: Adapter = {
    refresh() {
      refreshes++;
    },
    current: () => entities,
  };
  return {
    adapter,
    set(next: Entity[]) {
      entities = next;
    },
    refreshCount: () => refreshes,
  };
}

describe('createWorld', () => {
  it('adopts a source’s first sighting silently', () => {
    const source = swappable();
    source.set([entity('a', 'ridgeway', 'up'), entity('b', 'ridgeway', 'down')]);
    const world = createWorld([source.adapter]);
    expect(world.tick(0)).toEqual([]);
    expect(world.snapshot(0).entities).toHaveLength(2);
  });

  it('announces transitions after the first sighting', () => {
    const source = swappable();
    source.set([entity('a', 'ridgeway', 'up'), entity('b', 'ridgeway', 'up')]);
    const world = createWorld([source.adapter]);
    world.tick(0);
    source.set([entity('a', 'ridgeway', 'down'), entity('b', 'ridgeway', 'up')]);
    expect(world.tick(1000)).toEqual([
      { entityId: 'a', from: 'up', to: 'down', at: 1000 },
    ]);
  });

  it('treats a late arrival on a lit source as coming from unknown', () => {
    const source = swappable();
    source.set([entity('a', 'ridgeway', 'up')]);
    const world = createWorld([source.adapter]);
    world.tick(0);
    source.set([entity('a', 'ridgeway', 'up'), entity('c', 'ridgeway', 'up')]);
    expect(world.tick(1000)).toEqual([
      { entityId: 'c', from: 'unknown', to: 'up', at: 1000 },
    ]);
  });

  it('lets a vanished entity leave without an event', () => {
    const source = swappable();
    source.set([entity('a', 'ridgeway', 'up'), entity('b', 'ridgeway', 'up')]);
    const world = createWorld([source.adapter]);
    world.tick(0);
    source.set([entity('b', 'ridgeway', 'up')]);
    expect(world.tick(1000)).toEqual([]);
    expect(world.snapshot(1000).entities.map((e) => e.id)).toEqual(['b']);
  });

  it('keeps first sightings per source', () => {
    const one = swappable();
    const two = swappable();
    one.set([entity('a', 'one', 'up')]);
    const world = createWorld([one.adapter, two.adapter]);
    expect(world.tick(0)).toEqual([]);
    one.set([entity('a', 'one', 'down')]);
    two.set([entity('b', 'two', 'up')]);
    expect(world.tick(1000)).toEqual([
      { entityId: 'a', from: 'up', to: 'down', at: 1000 },
    ]);
  });

  it('nudges once when a source is first seen', () => {
    const source = swappable();
    const seen: string[] = [];
    source.set([entity('a', 'ridgeway', 'up')]);
    const world = createWorld([source.adapter], {
      onFirstSighting: (src) => seen.push(src),
    });
    world.tick(0);
    world.tick(1000);
    expect(seen).toEqual(['ridgeway']);
  });

  it('refreshes every adapter on every tick', () => {
    const one = swappable();
    const two = swappable();
    const world = createWorld([one.adapter, two.adapter]);
    world.tick(0);
    world.tick(1000);
    expect(one.refreshCount()).toBe(2);
    expect(two.refreshCount()).toBe(2);
  });

  it('clones what the snapshot hands out', () => {
    const source = swappable();
    source.set([{ ...entity('a', 'ridgeway', 'up'), metrics: { latencyMs: 10 } }]);
    const world = createWorld([source.adapter]);
    world.tick(0);
    const first = world.snapshot(0);
    first.entities[0].status = 'down';
    first.entities[0].metrics!.latencyMs = 999;
    const second = world.snapshot(1000);
    expect(second.entities[0].status).toBe('up');
    expect(second.entities[0].metrics?.latencyMs).toBe(10);
  });

  it('lights the synthetic estate through the world', () => {
    const estate = createSyntheticEstate({ seed: 3, size: 40 });
    const world = createWorld([syntheticAdapter(estate)]);
    expect(world.tick(0)).toEqual([]); // the estate arrives, silently
    expect(world.snapshot(0).entities).toHaveLength(40);
    let fired = 0;
    for (let tick = 1; tick <= 300; tick++) fired += world.tick(tick * 2000).length;
    expect(fired).toBeGreaterThan(0);
  });

  it('carries the synthetic traffic through the world', () => {
    const estate = createSyntheticEstate({ seed: 3, size: 40 });
    const world = createWorld([syntheticAdapter(estate)]);
    world.tick(0);
    const traffic = world.snapshot(0).traffic;
    expect(traffic).toBeDefined();
    expect(Object.keys(traffic!.counts).sort()).toEqual(['broadcast', 'tcp', 'udp']);
  });

  it('reads no traffic from a source that watches none', () => {
    const source = swappable();
    source.set([entity('a', 'ridgeway', 'up')]);
    const world = createWorld([source.adapter]);
    world.tick(0);
    expect(world.snapshot(0).traffic).toBeUndefined();
  });
});

/** Runs a light through the world for eight minutes, its metrics drifting by
 *  `step` each minute, and reads the trend the world handed back. */
function trendOfALight(
  step: number,
  metrics: (latency: number) => Record<string, number>,
): number | undefined {
  const source = swappable();
  const world = createWorld([source.adapter]);
  let latency = 100;
  for (let minute = 0; minute < 8; minute++) {
    latency += step;
    source.set([{ ...entity('a', 'ridgeway', 'up'), metrics: metrics(latency) }]);
    world.tick(minute * 60_000);
  }
  return world.snapshot(7 * 60_000).entities[0].metrics?.trend;
}

describe('the world reads trends from history', () => {
  it('reads a climbing latency as degrading', () => {
    expect(trendOfALight(10, (latency) => ({ latencyMs: latency }))).toBe(-0.33);
  });

  it('reads a falling latency as improving', () => {
    expect(trendOfALight(-10, (latency) => ({ latencyMs: latency }))).toBe(0.5);
  });

  it('leaves a metric the channel does not read neutral', () => {
    expect(trendOfALight(10, (latency) => ({ value: latency }))).toBeUndefined();
  });

  it('leaves an entity that carries its own trend alone', () => {
    expect(trendOfALight(0, (latency) => ({ latencyMs: latency, trend: 0.5 }))).toBe(0.5);
  });

  it('reads no trend until the history has a past', () => {
    const source = swappable();
    const world = createWorld([source.adapter]);
    source.set([{ ...entity('a', 'ridgeway', 'up'), metrics: { latencyMs: 10 } }]);
    world.tick(0);
    source.set([{ ...entity('a', 'ridgeway', 'up'), metrics: { latencyMs: 20 } }]);
    world.tick(60_000);
    expect(world.snapshot(60_000).entities[0].metrics?.trend).toBeUndefined();
  });
});