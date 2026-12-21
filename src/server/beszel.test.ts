import { describe, expect, it } from 'vitest';
import { containerStatus, containerToEntity, stackOf, statsToMetrics, systemToEntity } from './beszel';
import type { BeszelContainer, BeszelStats, BeszelSystem } from './beszel';

function system(status: string): BeszelSystem {
  return { id: 'abc123', name: 'harbor', status };
}

function container(fields: Partial<BeszelContainer> = {}): BeszelContainer {
  return {
    id: 'ctr001',
    name: 'paperless-ngx-webserver-1',
    status: 'Up 6 days',
    health: 2,
    system: 'abc123',
    cpu: 0.5,
    memory: 116.5,
    ...fields,
  };
}

describe('statsToMetrics', () => {
  it('reads the flat numbers a stats record carries', () => {
    const stats: BeszelStats = { cpu: 12.5, mp: 40, dp: 61, la: [0.5, 0.4, 0.3] };
    expect(statsToMetrics(stats)).toEqual({ cpuPct: 12.5, memoryPct: 40, diskPct: 61, load: 0.5 });
  });

  it('skips the keys a record does not carry', () => {
    expect(statsToMetrics({ cpu: 3 })).toEqual({ cpuPct: 3 });
  });

  it('reads no load when the record carries none', () => {
    expect(statsToMetrics({ mp: 40 })).toEqual({ memoryPct: 40 });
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
      cpuPct: 12.5,
      memoryPct: 40,
      diskPct: 61,
      load: 0.5,
    });
  });

  it('reads a system with no stats record as status only', () => {
    expect(systemToEntity('beszel', system('up')).metrics).toBeUndefined();
  });
});

describe('containerStatus', () => {
  it('reads a running container with a healthy check as up', () => {
    expect(containerStatus(container({ status: 'Up 6 days', health: 2 }))).toBe('up');
  });

  it('reads a running container with no healthcheck as up', () => {
    expect(containerStatus(container({ status: 'Up 2 weeks', health: 0 }))).toBe('up');
  });

  it('reads a running container whose check fails as degraded', () => {
    expect(containerStatus(container({ status: 'Up 6 days', health: 3 }))).toBe('degraded');
  });

  it('reads an exited container as down', () => {
    expect(containerStatus(container({ status: 'Exited (1) 2 hours ago' }))).toBe('down');
  });

  it('reads a dead container as down', () => {
    expect(containerStatus(container({ status: 'Dead' }))).toBe('down');
  });

  it('reads a created container as pending', () => {
    expect(containerStatus(container({ status: 'Created' }))).toBe('pending');
  });

  it('reads a paused container as maintenance', () => {
    expect(containerStatus(container({ status: 'Paused' }))).toBe('maintenance');
  });

  it('reads a status it does not know as unknown', () => {
    expect(containerStatus(container({ status: 'Removal interrupted' }))).toBe('unknown');
  });
});

describe('stackOf', () => {
  it('reads the compose stack from the name prefix before a dash', () => {
    expect(stackOf('paperless-ngx-webserver-1')).toBe('paperless');
  });

  it('reads the stack across an underscore', () => {
    expect(stackOf('grampsweb_celery')).toBe('grampsweb');
  });

  it('carries no stack for a name with no separator', () => {
    expect(stackOf('pihole')).toBeUndefined();
  });
});

describe('containerToEntity', () => {
  it('derives the id from the source and the container id', () => {
    const entity = containerToEntity('beszel', container());
    expect(entity.id).toBe('beszel:ctr001');
    expect(entity.source).toBe('beszel');
  });

  it('names the light after the container', () => {
    expect(containerToEntity('beszel', container()).name).toBe('paperless-ngx-webserver-1');
  });

  it('reads the light as a service kind', () => {
    expect(containerToEntity('beszel', container()).kind).toBe('service');
  });

  it('carries the stack and the host as tags, the stack leading', () => {
    const entity = containerToEntity('beszel', container(), 'harbor');
    expect(entity.tags).toEqual(['stack=paperless', 'host=harbor']);
  });

  it('carries only the host tag for a container with no stack', () => {
    const entity = containerToEntity('beszel', container({ name: 'pihole' }), 'harbor');
    expect(entity.tags).toEqual(['host=harbor']);
  });

  it('carries no tags when there is no stack and no resolved host', () => {
    expect(containerToEntity('beszel', container({ name: 'pihole' })).tags).toBeUndefined();
  });

  it('carries the cpu and memory as metrics', () => {
    const entity = containerToEntity('beszel', container({ cpu: 0.5, memory: 116.5 }));
    expect(entity.metrics).toEqual({ cpuPct: 0.5, memoryMb: 116.5 });
  });

  it('reads the status from the Docker status and the healthcheck', () => {
    expect(containerToEntity('beszel', container({ status: 'Up 6 days', health: 3 })).status).toBe(
      'degraded',
    );
  });
});