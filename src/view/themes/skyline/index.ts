// A night city seen from across the water. The sky follows the clock and the
// season follows the calendar — the environment is the view's reading of the
// wall clock, and the server stays theme-agnostic and knows nothing of it
// (UI.md). The roads below carry the traffic a tap observed; the density is
// the data's, their motion the scene's.

import type { Entity } from '../../../shared/model';
import { environmentAt } from '../../environment';
import { drawCity, drawForeground, drawSky, drawStreet } from './scene';
import { drawAnimated, drawSelectionRing, drawStatic, transitionLook, warmthFor } from './lights';
import { place } from './placement';
import { drawTraffic } from './traffic';
import type { Theme } from '..';

// How close the pointer must come to a window to name it, px. The windows are
// small and the city is dense; the nearest window within reach wins.
const HIT_RADIUS = 14;

export const skylineTheme: Theme = {
  id: 'skyline',
  drawBackdrop(ctx, w, h) {
    // The city is an open scene, so it carries the environment — but every sky
    // anchor stays dark, so the city reads as night at any hour.
    drawSky(ctx, w, h, environmentAt(new Date()));
    drawCity(ctx, w, h);
    drawStreet(ctx, w, h);
  },
  drawForeground,
  drawTraffic,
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