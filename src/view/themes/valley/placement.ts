// Procedural placement: lights are placed by a rule tied to the scene (UI.md),
// not by hand and not on a grid. Each source is a district; its lights cluster
// around a seeded center in the valley, deterministic from the entity id.

import type { Entity } from '../../../shared/model';
import { clusterDistricts } from '../districts';
import { VALLEY } from './theme';
import type { Placed } from '..';

export function place(entities: Entity[]): Placed[] {
  return clusterDistricts(entities, VALLEY);
}