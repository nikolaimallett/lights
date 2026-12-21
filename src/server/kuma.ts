// Uptime Kuma adapter (design.md §Ingestion): one monitor becomes one light.
// Kuma speaks Socket.IO — its private, real-time interface — so this is the
// one place lights reaches for a protocol client instead of plain node:http
// (the exception AGENTS.md notes). The socket, not a poll, keeps the set
// fresh, so refresh() is a no-op.

import { io } from 'socket.io-client';
import type { Entity, Kind, Probe, Source, Status } from '../shared/model';
import type { Adapter } from './ingest';

// The slice of Kuma's Monitor object lights reads. Kuma's Socket.IO is a
// private interface whose shape has drifted between releases, so these are
// deliberately partial — re-check them against a live instance on upgrade.
export interface KumaTag {
  name: string;
  value?: string | null;
  color?: string;
}

export interface KumaMonitor {
  id: number;
  name: string;
  type: string;
  /** False when the monitor is paused. */
  active: boolean;
  tags?: KumaTag[];
}

export interface KumaHeartbeat {
  monitorID: number;
  /** 0 = down, 1 = up, 2 = pending, 3 = maintenance. */
  status: number;
  ping?: number | null;
}

// Kuma heartbeat status codes (src/util: 0=DOWN, 1=UP, 2=PENDING, 3=MAINTENANCE).
const STATUS_BY_CODE: Record<number, Status> = {
  0: 'down',
  1: 'up',
  2: 'pending',
  3: 'maintenance',
};

// Monitor type → how lights checks it. Kuma has many types; lights maps the
// ones it knows a probe for and lets the rest read as a plain service.
const PROBE_BY_TYPE: Record<string, Probe> = {
  ping: 'ping',
  http: 'http',
  keyword: 'http',
  port: 'tcp',
  dns: 'dns',
};

// A ping monitor watches a host; everything else lights reads as a service.
const KIND_BY_TYPE: Record<string, Kind> = {
  ping: 'host',
};

/** A Kuma tag as a plain string: its name, or "name=value" when it carries a
 *  value — the key/value distinction a school of fish groups by (flows.md). */
export function tagToString(tag: KumaTag): string {
  return typeof tag.value === 'string' && tag.value !== ''
    ? `${tag.name}=${tag.value}`
    : tag.name;
}

/** Map one Kuma monitor — and its latest heartbeat, if any — to an entity.
 *  Pure, so it is testable against fixtures without a socket. A monitor with
 *  no heartbeat yet is unknown, unless it is paused, which reads as
 *  maintenance. */
export function monitorToEntity(
  sourceId: string,
  monitor: KumaMonitor,
  heartbeat?: KumaHeartbeat,
): Entity {
  const ping = heartbeat?.ping;
  const tags = monitor.tags?.map(tagToString);
  let status: Status;
  if (heartbeat) {
    status = STATUS_BY_CODE[heartbeat.status] ?? 'unknown';
  } else if (monitor.active === false) {
    status = 'maintenance';
  } else {
    status = 'unknown';
  }
  return {
    id: `${sourceId}:${monitor.id}`,
    source: sourceId,
    name: monitor.name,
    kind: KIND_BY_TYPE[monitor.type] ?? 'service',
    probe: PROBE_BY_TYPE[monitor.type],
    tags: tags && tags.length > 0 ? tags : undefined,
    status,
    metrics: typeof ping === 'number' ? { latencyMs: ping } : undefined,
  };
}

/** The Uptime Kuma adapter: a Socket.IO client that keeps its entity set
 *  fresh from the monitor list and the heartbeat stream. */
export function kumaAdapter(source: Source, token: string): Adapter {
  const url = source.url;
  if (!url) {
    throw new Error(`kuma source "${source.id}" needs a url`);
  }

  const monitors = new Map<number, KumaMonitor>();
  const heartbeats = new Map<number, KumaHeartbeat>();
  let entities: Entity[] = [];

  const rebuild = () => {
    entities = [...monitors.values()].map((monitor) =>
      monitorToEntity(source.id, monitor, heartbeats.get(monitor.id)),
    );
  };

  const socket = io(url);

  // Re-login on every (re)connection: after a drop the transport returns but
  // the server no longer counts the socket as authenticated, so without this
  // the monitor list and heartbeats never arrive again.
  socket.on('connect', () => {
    socket.emit('loginByToken', token, (res: { ok?: boolean; msg?: string }) => {
      if (!res?.ok) {
        console.error(`lights: kuma "${source.id}" login refused: ${res?.msg ?? 'no message'}`);
      }
    });
  });

  socket.on('monitorList', (list: Record<string, KumaMonitor>) => {
    for (const monitor of Object.values(list ?? {})) {
      monitors.set(monitor.id, monitor);
    }
    rebuild();
  });

  socket.on('heartbeat', (heartbeat: KumaHeartbeat) => {
    if (heartbeat && typeof heartbeat.monitorID === 'number') {
      heartbeats.set(heartbeat.monitorID, heartbeat);
      rebuild();
    }
  });

  socket.on('disconnect', (reason: string) => {
    console.error(`lights: kuma "${source.id}" disconnected: ${reason}`);
  });

  socket.on('connect_error', (error: Error) => {
    console.error(`lights: kuma "${source.id}" cannot reach ${url}: ${error.message}`);
  });

  return {
    refresh() {
      // Push adapter: the socket keeps current() fresh; nothing to poll.
    },
    current() {
      return entities;
    },
  };
}