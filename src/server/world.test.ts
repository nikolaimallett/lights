import { describe, expect, it } from 'vitest';
import { diff } from './world';
import type { Entity, Status } from '../shared/model';

function entity(id: string, status: Status, latency = 10): Entity {
  return { id, source: 'test', name: id, kind: 'host', status, metrics: { latency } };
}

describe('diff', () => {
  it('emits an event for every status change', () => {
    const prev = [entity('a', 'up'), entity('b', 'up')];
    const next = [entity('a', 'down'), entity('b', 'maintenance')];
    expect(diff(prev, next, 100)).toEqual([
      { entityId: 'a', from: 'up', to: 'down', at: 100 },
      { entityId: 'b', from: 'up', to: 'maintenance', at: 100 },
    ]);
  });

  it('emits nothing when only metrics changed', () => {
    const prev = [entity('a', 'up', 10)];
    const next = [entity('a', 'up', 90)];
    expect(diff(prev, next, 100)).toEqual([]);
  });

  it('emits nothing when nothing changed', () => {
    const prev = [entity('a', 'up')];
    expect(diff(prev, [entity('a', 'up')], 100)).toEqual([]);
  });

  it('treats an entity missing from prev as coming from unknown', () => {
    expect(diff([], [entity('a', 'up')], 100)).toEqual([
      { entityId: 'a', from: 'unknown', to: 'up', at: 100 },
    ]);
  });
});