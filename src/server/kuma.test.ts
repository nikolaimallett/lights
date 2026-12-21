import { describe, expect, it } from 'vitest';
import { monitorToEntity, tagToString } from './kuma';
import type { KumaHeartbeat, KumaMonitor } from './kuma';

function monitor(overrides: Partial<KumaMonitor> = {}): KumaMonitor {
  return { id: 1, name: 'web', type: 'http', active: true, ...overrides };
}

function heartbeat(overrides: Partial<KumaHeartbeat> = {}): KumaHeartbeat {
  return { monitorID: 1, status: 1, ...overrides };
}

describe('tagToString', () => {
  it('uses the bare name when the tag carries no value', () => {
    expect(tagToString({ name: 'production' })).toBe('production');
  });

  it('uses the bare name when the value is empty or null', () => {
    expect(tagToString({ name: 'production', value: '' })).toBe('production');
    expect(tagToString({ name: 'production', value: null })).toBe('production');
  });

  it('joins name and value when the tag carries one', () => {
    expect(tagToString({ name: 'env', value: 'prod' })).toBe('env=prod');
  });
});

describe('monitorToEntity', () => {
  it('derives the id from the source and the monitor id', () => {
    const entity = monitorToEntity('kuma', monitor({ id: 7 }));
    expect(entity.id).toBe('kuma:7');
    expect(entity.source).toBe('kuma');
    expect(entity.name).toBe('web');
  });

  it('maps each monitor type to its probe and kind', () => {
    expect(monitorToEntity('k', monitor({ type: 'ping' }))).toMatchObject({
      probe: 'ping',
      kind: 'host',
    });
    expect(monitorToEntity('k', monitor({ type: 'http' }))).toMatchObject({
      probe: 'http',
      kind: 'service',
    });
    expect(monitorToEntity('k', monitor({ type: 'keyword' }))).toMatchObject({
      probe: 'http',
      kind: 'service',
    });
    expect(monitorToEntity('k', monitor({ type: 'port' }))).toMatchObject({
      probe: 'tcp',
      kind: 'service',
    });
    expect(monitorToEntity('k', monitor({ type: 'dns' }))).toMatchObject({
      probe: 'dns',
      kind: 'service',
    });
  });

  it('lets an unknown monitor type read as a plain service', () => {
    const entity = monitorToEntity('k', monitor({ type: 'steam' }));
    expect(entity.probe).toBeUndefined();
    expect(entity.kind).toBe('service');
  });

  it('maps heartbeat status codes to lights statuses', () => {
    expect(monitorToEntity('k', monitor(), heartbeat({ status: 0 })).status).toBe('down');
    expect(monitorToEntity('k', monitor(), heartbeat({ status: 1 })).status).toBe('up');
    expect(monitorToEntity('k', monitor(), heartbeat({ status: 2 })).status).toBe('pending');
    expect(monitorToEntity('k', monitor(), heartbeat({ status: 3 })).status).toBe('maintenance');
  });

  it('reads a paused monitor with no heartbeat as maintenance', () => {
    expect(monitorToEntity('k', monitor({ active: false })).status).toBe('maintenance');
  });

  it('reads an active monitor with no heartbeat as unknown', () => {
    expect(monitorToEntity('k', monitor({ active: true })).status).toBe('unknown');
  });

  it('carries the heartbeat ping as latencyMs', () => {
    const entity = monitorToEntity('k', monitor(), heartbeat({ ping: 42 }));
    expect(entity.metrics).toEqual({ latencyMs: 42 });
  });

  it('omits metrics when the ping is absent or null', () => {
    expect(monitorToEntity('k', monitor(), heartbeat({ ping: null })).metrics).toBeUndefined();
    expect(monitorToEntity('k', monitor()).metrics).toBeUndefined();
  });

  it('carries tags as plain strings, or none', () => {
    const withTags = monitorToEntity(
      'k',
      monitor({ tags: [{ name: 'env', value: 'prod' }, { name: 'team' }] }),
    );
    expect(withTags.tags).toEqual(['env=prod', 'team']);

    expect(monitorToEntity('k', monitor({ tags: [] })).tags).toBeUndefined();
    expect(monitorToEntity('k', monitor()).tags).toBeUndefined();
  });
});