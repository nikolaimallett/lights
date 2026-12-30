// The world model, shared between server and view (design.md).

export type SourceType = 'synthetic' | 'uptime-kuma' | 'prometheus' | 'beszel';

export interface Source {
  id: string;
  type: SourceType;
  /** Base URL of the source — real sources only. */
  url?: string;
  /** A reference to credentials, never inline (design.md §Credentials). */
  credentials?: string;
  /** Poll interval in ms; real-time sources ignore it. */
  interval?: number;
  /** PromQL expressions to run; prometheus sources only (design.md §Ingestion). */
  queries?: string[];
}

// A light that is lit but unwell: running, yet the source reports it failing
// — a Docker container whose healthcheck fails. It reads between up and down:
// alive, but not alright (design.md §World model).
export type Status = 'up' | 'down' | 'pending' | 'maintenance' | 'degraded' | 'unknown';

export type Kind = 'host' | 'service' | 'endpoint' | 'query';

// The kinds of traffic a tap observes. They are not entities — an entity is
// the smallest thing that gets a light — they are the estate's observed
// traffic, the channel a scene with roads reads (design.md §Network tap).
export type TrafficKind = 'broadcast' | 'tcp' | 'udp';

/** The traffic observed on the estate's network: a count per kind. Traffic is
 *  world data, not a scene's; the server stays theme-agnostic and a scene with
 *  roads is what draws it. Absent from a snapshot when no source observes
 *  traffic yet (a real tap is the ideal; the synthetic estate stands in
 *  until it lands). */
export interface Traffic {
  counts: Record<TrafficKind, number>;
}

/** How an entity is monitored — the aquarium's species channel. */
export type Probe = 'ping' | 'http' | 'tcp' | 'dns';

export interface Entity {
  /** Stable identifier, derived from source + native id. */
  id: string;
  /** Which source produced this entity. */
  source: string;
  name: string;
  kind: Kind;
  /** How the entity is checked. Scenes that read it fall back quietly
   *  without one; `kind` stays off the canvas. */
  probe?: Probe;
  /** Tags carried from the source — Uptime Kuma monitor tags, as plain
   *  strings. A shared tag means "related" to a scene that groups by it
   *  (flows.md 0.3.0); optional, and off the canvas when absent. */
  tags?: string[];
  status: Status;
  /** Metrics as plain numbers — a key may carry its unit as a suffix
   *  (latencyMs, cpuPct, memoryMb); a unit lights cannot know (a PromQL
   *  value) stays bare rather than guessed. */
  metrics?: Record<string, number>;
}

/** A state transition — the only thing allowed to animate. */
export interface Event {
  entityId: string;
  from: Status;
  to: Status;
  at: number;
  /** Optional metric change that motivated the transition. */
  delta?: { key: string; value: number };
}

/** The current world, sent in full on every stream connect. */
export interface Snapshot {
  at: number;
  entities: Entity[];
  /** The traffic a tap observed, when any source observes it; absent when the
   *  estate has no traffic to read. */
  traffic?: Traffic;
}