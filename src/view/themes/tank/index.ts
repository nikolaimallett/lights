// The aquarium: a dim tank seen from the front, fish for the estate.

import { drawBackdrop, drawForeground } from './scene';
import { drawFish } from './fish';
import { placeFish } from './placement';
import type { Theme } from '..';

export const tankTheme: Theme = {
  id: 'tank',
  drawBackdrop,
  drawForeground,
  place: placeFish,
  drawEntity(ctx, x, y, entity, now, anim, w, h) {
    drawFish(ctx, w, h, x, y, entity, now, anim);
  },
};