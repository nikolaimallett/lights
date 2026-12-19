// One world, fed by adapters (design.md §Ingestion): every source contributes
// its current entity set, the merged set is diffed against what the world held
// a moment ago, and transitions come out of one place no matter how many
// sources there are.

import type { Entity, Event, Snapshot } from '../shared/model';
import { diff } from './world';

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

  return {
    snapshot(at = Date.now()) {
      return {
        at,
        entities: [...entities.values()].map((entity) => ({
          ...entity,
          metrics: entity.metrics ? { ...entity.metrics } : undefined,
        })),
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
      entities = next;
      return fired;
    },
  };
}