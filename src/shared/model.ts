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
}

export type Status = 'up' | 'down' | 'pending' | 'maintenance' | 'unknown';

export type Kind = 'host' | 'service' | 'endpoint' | 'query';

export interface Entity {
  /** Stable identifier, derived from source + native id. */
  id: string;
  /** Which source produced this entity. */
  source: string;
  name: string;
  kind: Kind;
  status: Status;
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
}