// The view's copy of the world: snapshots replace it, transitions update it.
// The server stays theme-agnostic; everything visual is derived here.

import type { Entity, Event, Snapshot, Traffic } from '../shared/model';

export type WorldListener = () => void;

export interface World {
  readonly entities: ReadonlyMap<string, Entity>;
  /** The traffic a tap observed, off the latest snapshot; undefined when the
   *  estate reads no traffic (a real-source install awaits its tap). */
  readonly traffic: Traffic | undefined;
  /** Replace the world — what every stream connect sends. */
  applySnapshot(snapshot: Snapshot): void;
  /** Apply one transition, returning it when applied. Unknown entities are
   *  ignored (a reconnect's snapshot resyncs; there is no replay buffer in
   *  0.1.0). */
  applyEvent(event: Event): Event | null;
  /** Subscribe to world changes; returns the unsubscribe function. */
  subscribe(listener: WorldListener): () => void;
}

export function createWorld(): World {
  let entities = new Map<string, Entity>();
  let traffic: Traffic | undefined;
  const listeners = new Set<WorldListener>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    get entities() {
      return entities;
    },
    get traffic() {
      return traffic;
    },
    applySnapshot(snapshot) {
      entities = new Map(snapshot.entities.map((entity) => [entity.id, entity]));
      // Traffic rides the snapshot; a transition never changes it.
      traffic = snapshot.traffic;
      notify();
    },
    applyEvent(event) {
      const entity = entities.get(event.entityId);
      if (!entity) return null;
      entities.set(event.entityId, { ...entity, status: event.to });
      notify();
      return event;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}