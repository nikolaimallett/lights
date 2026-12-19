import { describe, expect, it } from 'vitest';
import { statsToMetrics, systemToEntity } from './beszel';
import type { BeszelStats, BeszelSystem } from './beszel';

function system(status: string): BeszelSystem {
  return { id: 'abc123', name: 'harbor', status };
}

describe('statsToMetrics', () => {
  it('reads the flat numbers a stats record carries', () => {
    const stats: BeszelStats = { cpu: 12.5, mp: 40, dp: 61, la: [0.5, 0.4, 0.3] };
    expect(statsToMetrics(stats)).toEqual({ cpu: 12.5, memory: 40, disk: 61, load: 0.5 });
  });

  it('skips the keys a record does not carry', () => {
    expect(statsToMetrics({ cpu: 3 })).toEqual({ cpu: 3 });
  });

  it('reads no load when the record carries none', () => {
    expect(statsToMetrics({ mp: 40 })).toEqual({ memory: 40 });
  });

  it('reads no metrics from an empty record', () => {
    expect(statsToMetrics({})).toBeUndefined();
  });

  it('reads no metrics from no record at all', () => {
    expect(statsToMetrics(undefined)).toBeUndefined();
  });
});

describe('systemToEntity', () => {
  it('derives the id from the source and the system id', () => {
    const entity = systemToEntity('beszel', system('up'));
    expect(entity.id).toBe('beszel:abc123');
    expect(entity.source).toBe('beszel');
  });

  it('names the light after the system', () => {
    expect(systemToEntity('beszel', system('up')).name).toBe('harbor');
  });

  it('reads the light as a host kind', () => {
    expect(systemToEntity('beszel', system('up')).kind).toBe('host');
  });

  it('carries no probe — Beszel reads every system the same way', () => {
    expect(systemToEntity('beszel', system('up')).probe).toBeUndefined();
  });

  it('carries no tags — Beszel systems have none', () => {
    expect(systemToEntity('beszel', system('up')).tags).toBeUndefined();
  });

  it('maps up to up', () => {
    expect(systemToEntity('beszel', system('up')).status).toBe('up');
  });

  it('maps down to down', () => {
    expect(systemToEntity('beszel', system('down')).status).toBe('down');
  });

  it('maps paused to maintenance', () => {
    expect(systemToEntity('beszel', system('paused')).status).toBe('maintenance');
  });

  it('maps pending to pending', () => {
    expect(systemToEntity('beszel', system('pending')).status).toBe('pending');
  });

  it('maps a status it does not know to unknown', () => {
    expect(systemToEntity('beszel', system('sideways')).status).toBe('unknown');
  });

  it('carries metrics when a stats record is along', () => {
    const stats: BeszelStats = { cpu: 12.5, mp: 40, dp: 61, la: [0.5, 0.4, 0.3] };
    expect(systemToEntity('beszel', system('up'), stats).metrics).toEqual({
      cpu: 12.5,
      memory: 40,
      disk: 61,
      load: 0.5,
    });
  });

  it('reads a system with no stats record as status only', () => {
    expect(systemToEntity('beszel', system('up')).metrics).toBeUndefined();
  });
});