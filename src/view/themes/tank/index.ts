// The aquarium: a dim tank seen from the front, fish for the estate.

import type { Entity } from '../../../shared/model';
import { drawBackdrop, drawForeground } from './scene';
import { drawFish } from './fish';
import { placeFish } from './placement';
import { updateSchools } from './schooling';
import type { Placed, Theme } from '..';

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
};