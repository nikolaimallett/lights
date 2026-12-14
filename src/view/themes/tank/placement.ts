// Procedural placement: the same district rule the valley reads, reinterpreted
// as the water column — each source is a district; its fish cluster around a
// seeded center, deterministic from the entity id (UI.md). The wander rides
// on top of the home point, bounded, so districts stay readable.

import type { Entity } from '../../../shared/model';
import { clusterDistricts } from '../districts';
import { WATER_COLUMN } from './theme';
import type { Placed } from '..';

export function placeFish(entities: Entity[]): Placed[] {
  return clusterDistricts(entities, WATER_COLUMN);
}