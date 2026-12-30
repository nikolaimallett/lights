// One world, fed by adapters (design.md §Ingestion): every source contributes
// its current entity set, the merged set is diffed against what the world held
// a moment ago, and transitions come out of one place no matter how many
// sources there are.

import type { Entity, Event, Snapshot, Traffic } from '../shared/model';
import { createHistory } from './history';
import { diff } from './world';

// The trend channel reads the first of these an entity carries. Both read
// higher-is-worse — a latency or a load below its baseline is a light on the
// upswing — and a metric lights cannot read a direction for (a PromQL value,
// a busy-but-healthy CPU) leaves the light neutral rather than guessing.
const TRENDY_KEYS = ['latencyMs', 'load'] as const;

/** A source's contribution to the world. A pull adapter polls on its own
 *  schedule inside refresh(); a push adapter ignores it — its socket keeps
 *  current() fresh. An adapter's cache outlives a disconnection: stale lights
 *  beat none, and a reconnected source diffs from what the wall last saw.
 *  refresh() must not throw — an adapter logs its own failures. */
export interface Adapter {
  /** Nudge the adapter toward fresh state; the world calls it every tick. */
  refresh(): void;
  /** The adapter's current entity set; empty until its first refresh lands. */
  current(): Entity[];
  /** The traffic this source observed, when it observes any. A network tap
   *  reads traffic and no entities; the synthetic estate reads both. Absent
   *  for a source that watches nothing on the wire. */
  traffic?(): Traffic;
}

export interface WorldOptions {
  /** Called when a source's entities are seen for the first time. First
   *  sighting is adopted silently (an estate arriving is not a thousand
   *  transitions), so this nudge lets the server resync an already-connected
   *  wall right away instead of leaving it blank until the next snapshot. */
  onFirstSighting?: (source: string) => void;
}

export interface World {
  snapshot(at?: number): Snapshot;
  /** Refresh every adapter, merge their sets into the world, and diff against
   *  the world as it stood; returns the transitions that fired. A source's
   *  first sighting is adopted silently — an estate arriving is not a thousand
   *  transitions. Entities that leave every adapter's set leave the world
   *  without an event; the view resyncs from the next snapshot. */
  tick(now?: number): Event[];
}

export function createWorld(adapters: readonly Adapter[], options: WorldOptions = {}): World {
  let entities = new Map<string, Entity>();
  const seen = new Set<string>();
  const history = createHistory();

  /** The traffic the world has observed: the first source that reads any. A
   *  tap reads traffic and no entities; until a real tap lands, the synthetic
   *  estate is the only source that does, so a real-source install reads no
   *  traffic and its roads stay quiet. */
  function observedTraffic(): Traffic | undefined {
    for (const adapter of adapters) {
      const traffic = adapter.traffic?.();
      if (traffic) return traffic;
    }
    return undefined;
  }

  /** The trend a light's own history tells, when it tells one: the first
   *  metric the trend channel reads that the entity carries. An entity that
   *  already carries a trend — the synthetic estate narrates its own — is
   *  left as it is, and a metric lights cannot read a direction for leaves
   *  the light neutral rather than guessing. */
  function withTrend(entity: Entity): Entity {
    if (!entity.metrics || entity.metrics.trend !== undefined) return entity;
    for (const key of TRENDY_KEYS) {
      if (typeof entity.metrics[key] !== 'number') continue;
      const trend = history.trend(entity.id, key);
      // The first metric the channel reads is the light's; until its history
      // tells a story the light reads neutral.
      return trend === undefined
        ? entity
        : { ...entity, metrics: { ...entity.metrics, trend } };
    }
    return entity;
  }

  return {
    snapshot(at = Date.now()) {
      return {
        at,
        entities: [...entities.values()].map((entity) => ({
          ...entity,
          metrics: entity.metrics ? { ...entity.metrics } : undefined,
        })),
        traffic: observedTraffic(),
      };
    },
    tick(now = Date.now()) {
      for (const adapter of adapters) {
        try {
          adapter.refresh();
        } catch {
          // A refresh that fails leaves the adapter's last set standing;
          // the next tick tries again. The world does not narrate failures.
        }
      }

      const next = new Map<string, Entity>();
      for (const adapter of adapters) {
        for (const entity of adapter.current()) next.set(entity.id, entity);
      }

      // The world samples what it holds and forgets what it no longer does.
      for (const entity of next.values()) history.record(entity, now);
      history.prune(new Set(next.keys()));

      const events = diff([...entities.values()], [...next.values()], now);
      // First sighting: a source that has never lit before arrives all at
      // once; its entities are adopted, not announced.
      const first = new Set<string>();
      for (const entity of next.values()) {
        if (!seen.has(entity.source)) first.add(entity.source);
      }
      const fired =
        first.size === 0
          ? events
          : events.filter((event) => {
              const entity = next.get(event.entityId);
              return entity === undefined || !first.has(entity.source);
            });
      for (const source of first) {
        seen.add(source);
        options.onFirstSighting?.(source);
      }
      // The world hands out lights that carry their own history's trend; the
      // adapters' sets are left as they gave them.
      const trended = new Map<string, Entity>();
      for (const [id, entity] of next) trended.set(id, withTrend(entity));
      entities = trended;
      return fired;
    },
  };
}