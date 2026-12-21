// A night valley seen from a ridge. The sky follows the clock and the season
// follows the calendar — the environment is the view's reading of the wall
// clock, and the server stays theme-agnostic and knows nothing of it (UI.md).

import type { Entity } from '../../../shared/model';
import { environmentAt } from '../../environment';
import { drawFarRidge, drawNearRidge, drawSky } from './scene';
import { drawAnimated, drawSelectionRing, drawStatic, transitionLook, warmthFor } from './lights';
import { place } from './placement';
import type { Theme } from '..';

// How close the pointer must come to a light to name it, px. The lights are
// small and the estate is dense; the nearest light within reach wins.
const HIT_RADIUS = 14;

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
  hitTest(x, y, placed, w, h) {
    let best: Entity | null = null;
    let bestDist = HIT_RADIUS;
    for (const p of placed) {
      const dist = Math.hypot(x - p.x * w, y - p.y * h);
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