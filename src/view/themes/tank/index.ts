// The aquarium: a dim tank seen from the front, fish for the estate.

import type { Entity } from '../../../shared/model';
import { drawBackdrop, drawForeground } from './scene';
import { drawSelectionRing, drawnAt, drawFish } from './fish';
import { placeFish } from './placement';
import { updateSchools } from './schooling';
import type { Placed, Theme } from '..';

// How close the pointer must come to a fish to name it, px — a fish's body,
// not its wake; sized for the largest species, nearest fish wins the overlap.
const HIT_RADIUS = 20;

// Placement also refreshes the school registry the motion reads, so a school
// is known before its fish are drawn; the placement itself is unchanged.
function place(entities: Entity[]): Placed[] {
  const placed = placeFish(entities);
  updateSchools(placed);
  return placed;
}

export const tankTheme: Theme = {
  id: 'tank',
  drawBackdrop,
  drawForeground,
  place,
  drawEntity(ctx, x, y, entity, now, anim, w, h) {
    drawFish(ctx, w, h, x, y, entity, now, anim);
  },
  hitTest(x, y, placed, w, h) {
    let best: Entity | null = null;
    let bestDist = HIT_RADIUS;
    for (const p of placed) {
      // A fish is named where it swims, not where it lives: a school travels
      // away from its placed points, and the pointer means the fish as drawn.
      const at = drawnAt(p.entity.id);
      const dist = Math.hypot(x - (at?.x ?? p.x * w), y - (at?.y ?? p.y * h));
      if (dist <= bestDist) {
        bestDist = dist;
        best = p.entity;
      }
    }
    return best;
  },
  drawSelection(ctx, x, y, entity) {
    drawSelectionRing(ctx, x, y, entity);
  },
};