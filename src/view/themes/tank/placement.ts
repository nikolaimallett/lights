// Procedural placement: the same district rule the valley reads, reinterpreted
// as the water column — each source is a district; its fish cluster around a
// seeded center, deterministic from the entity id (UI.md). Species then shape
// the vertical distribution within a district, so a district reads by source
// and by species at once. The wander rides on top of the home point, bounded,
// so districts stay readable.

import type { Entity } from '../../../shared/model';
import { unitHash } from '../../hash';
import { clusterDistricts } from '../districts';
import { SPECIES, WATER_COLUMN } from './theme';
import type { Placed } from '..';

// Salt for the depth draw — distinct from the district salts, since depth is
// the species' channel, not the district's.
const DEPTH_SALT = 85;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// A species' depth band, as a fraction of the water column. An entity without
// a probe reads as the most basic check — a guppy.
function depthFor(entity: Entity): number {
  const { center, spread } = SPECIES[entity.probe ?? 'ping'].depth;
  return clamp01(center + (unitHash(entity.id, DEPTH_SALT) - 0.5) * 2 * spread);
}

export function placeFish(entities: Entity[]): Placed[] {
  const column = WATER_COLUMN.bottom - WATER_COLUMN.top;
  return clusterDistricts(entities, WATER_COLUMN).map(({ entity, x }) => ({
    entity,
    x,
    y: WATER_COLUMN.top + column * depthFor(entity),
  }));
}