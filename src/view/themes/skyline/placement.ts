// Procedural placement: the same district rule the valley and the aquarium
// read, reinterpreted as the city — each source is a borough; the district
// rule places its lights horizontally, and the skyline lands each one on the
// building at that x, within the building's height. Deterministic from the
// entity id, so a window keeps its place across reloads (UI.md).

import type { Entity } from '../../../shared/model';
import { unitHash } from '../../hash';
import { clusterDistricts } from '../districts';
import { buildingAt, cityBuildings } from './cityscape';
import { CITY } from './theme';
import type { Placed } from '..';

// Salts for the window's place on its mass — distinct from the district salts
// and the city's, since a window's exact spot is the estate's, not the
// scene's.
const SALTS = { x: 401, y: 402 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// The city band the estate's windows live in (fractions of canvas height):
// from the tallest a mass reaches down to the ground line.
const BAND = { top: 0.2, bottom: CITY.ground };

export function place(entities: Entity[]): Placed[] {
  const buildings = cityBuildings();
  // The district rule spreads each borough's lights around a seeded horizontal
  // center; the skyline then reads the building at that x and seats the window
  // on it, so the estate reads as lit windows in the city and the districts
  // read by borough.
  return clusterDistricts(entities, BAND).map(({ entity, x }) => {
    const building = buildingAt(buildings, x);
    // The window's seat on the mass: its x within the mass's span, its y
    // within the mass's height — both deterministic from the entity id, and
    // held off the very edges so no window sits on a corner.
    const seatX = clamp01(building.x + (unitHash(entity.id, SALTS.x) - 0.5) * building.width * 0.72);
    const seatY =
      building.top +
      (CITY.ground - building.top) * (0.14 + 0.72 * unitHash(entity.id, SALTS.y));
    return { entity, x: seatX, y: seatY };
  });
}