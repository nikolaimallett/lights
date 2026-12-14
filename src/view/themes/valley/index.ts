// The default scene: a night valley seen from a ridge.

import { drawFarRidge, drawNearRidge, drawSky } from './scene';
import { drawAnimated, drawStatic, transitionLook, warmthFor } from './lights';
import { place } from './placement';
import type { Theme } from '..';

export const valleyTheme: Theme = {
  id: 'valley',
  drawBackdrop(ctx, w, h) {
    drawSky(ctx, w, h);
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