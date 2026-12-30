import { describe, expect, it } from 'vitest';
import { createWorld } from './world';
import type { Entity, Event, Snapshot, Status } from '../shared/model';

function entity(id: string, status: Status): Entity {
  return { id, source: 'test', name: id, kind: 'host', status, metrics: { latency: 10 } };
}

function transition(entityId: string, from: Status, to: Status): Event {
  return { entityId, from, to, at: 1 };
}

function snapshot(...entities: Entity[]): Snapshot {
  return { at: 0, entities };
}

describe('world', () => {
  it('holds the entities from a snapshot', () => {
    const world = createWorld();
    world.applySnapshot(snapshot(entity('a', 'up'), entity('b', 'down')));
    expect(world.entities.size).toBe(2);
    expect(world.entities.get('a')?.status).toBe('up');
    expect(world.entities.get('b')?.status).toBe('down');
  });

  it('holds the traffic off a snapshot', () => {
    const world = createWorld();
    world.applySnapshot({
      at: 0,
      entities: [entity('a', 'up')],
      traffic: { counts: { broadcast: 1, tcp: 2, udp: 3 } },
    });
    expect(world.traffic).toEqual({ counts: { broadcast: 1, tcp: 2, udp: 3 } });
  });

  it('reads no traffic when a snapshot carries none', () => {
    const world = createWorld();
    world.applySnapshot(snapshot(entity('a', 'up')));
    expect(world.traffic).toBeUndefined();
  });

  it('applies a transition to the entity status and returns it', () => {
    const world = createWorld();
    world.applySnapshot(snapshot(entity('a', 'up')));
    const event = transition('a', 'up', 'down');
    expect(world.applyEvent(event)).toBe(event);
    expect(world.entities.get('a')?.status).toBe('down');
  });

  it('replaces the world wholesale on a new snapshot', () => {
    const world = createWorld();
    world.applySnapshot(snapshot(entity('a', 'up'), entity('b', 'up')));
    world.applySnapshot(snapshot(entity('a', 'down')));
    expect(world.entities.size).toBe(1);
    expect(world.entities.get('a')?.status).toBe('down');
    expect(world.entities.has('b')).toBe(false);
  });

  it('ignores transitions for unknown entities', () => {
    const world = createWorld();
    world.applySnapshot(snapshot(entity('a', 'up')));
    expect(world.applyEvent(transition('ghost', 'up', 'down'))).toBeNull();
    expect(world.entities.size).toBe(1);
    expect(world.entities.get('a')?.status).toBe('up');
  });

  it('notifies subscribers on every change', () => {
    const world = createWorld();
    let calls = 0;
    world.subscribe(() => {
      calls += 1;
    });
    world.applySnapshot(snapshot(entity('a', 'up')));
    world.applyEvent(transition('a', 'up', 'down'));
    expect(calls).toBe(2);
  });

  it('stops notifying after unsubscribe', () => {
    const world = createWorld();
    let calls = 0;
    const unsubscribe = world.subscribe(() => {
      calls += 1;
    });
    unsubscribe();
    world.applySnapshot(snapshot(entity('a', 'up')));
    expect(calls).toBe(0);
  });
});