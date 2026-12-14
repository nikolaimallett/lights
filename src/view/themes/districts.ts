// The district rule, shared by scenes: each source is a district; its lights
// cluster around a seeded center, deterministic from the entity id (UI.md) —
// not by hand and not on a grid.

import type { Entity } from '../../shared/model';
import { unitHash } from '../hash';
import type { Placed } from '.';

/** The vertical band a scene's entities live in (fractions of canvas height). */
export interface Band {
  top: number;
  bottom: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function clusterDistricts(entities: Entity[], band: Band): Placed[] {
  // Districts map to regions by sorted source id, so placement is stable
  // regardless of the order entities arrive in.
  const sources = [...new Set(entities.map((e) => e.source))].sort();
  const region = new Map(sources.map((source, i) => [source, i]));
  const count = Math.max(sources.length, 1);
  const slot = 0.88 / count;

  return entities.map((entity) => {
    const i = region.get(entity.source) ?? 0;
    const center =
      0.06 + slot * (i + 0.5) + (unitHash(entity.source, 7) - 0.5) * slot * 0.4;
    const spread = slot * (0.28 + 0.22 * unitHash(entity.source, 8));
    // Two hashes sum to a triangular distribution peaked at the district core,
    // so towns read denser in the middle and thinner at the edges.
    const x = center + spread * (unitHash(entity.id, 1) + unitHash(entity.id, 2) - 1);
    const y = band.top + (band.bottom - band.top) * unitHash(entity.id, 3);
    return { entity, x: clamp01(x), y };
  });
}