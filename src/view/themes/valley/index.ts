// A night valley seen from a ridge. The sky follows the clock and the season
// follows the calendar — the environment is the view's reading of the wall
// clock, and the server stays theme-agnostic and knows nothing of it (UI.md).

import { environmentAt } from '../../environment';
import { drawFarRidge, drawNearRidge, drawSky } from './scene';
import { drawAnimated, drawStatic, transitionLook, warmthFor } from './lights';
import { place } from './placement';
import type { Theme } from '..';

export const valleyTheme: Theme = {
  id: 'valley',
  drawBackdrop(ctx, w, h) {
    drawSky(ctx, w, h, environmentAt(new Date()));
    drawFarRidge(ctx, w, h);
  },
  drawForeground(ctx, w, h) {
    drawNearRidge(ctx, w, h);
  },
  place,
  drawEntity(ctx, x, y, entity, now, anim) {
    if (anim) {
      const look = transitionLook(entity, anim.from, anim.to, warmthFor(entity), anim.t);
      drawAnimated(ctx, x, y, look);
    } else {
      drawStatic(ctx, x, y, entity, now);
    }
  },
};