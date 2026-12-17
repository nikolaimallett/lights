import type { Entity, Event } from '../shared/model';

/**
 * Diff two entity sets and emit an Event for every status change.
 * Entities that only changed metrics emit nothing: events are for state
 * transitions, not metric drift. 0.1.0 entities are never removed; an entity
 * missing from `prev` transitions from `unknown`.
 */
export function diff(prev: readonly Entity[], next: readonly Entity[], at: number): Event[] {
  const before = new Map(prev.map((e) => [e.id, e]));
  const events: Event[] = [];
  for (const entity of next) {
    const was = before.get(entity.id);
    const from = was?.status ?? 'unknown';
    if (from !== entity.status) {
      events.push({ entityId: entity.id, from, to: entity.status, at });
    }
  }
  return events;
}