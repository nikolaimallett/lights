// The city's masses: the buildings the scene draws and the placement lands the
// estate's windows on. The skyline is deterministic from a fixed seed — never
// a grid, never by hand — so a frame reads the same city every time (UI.md).

import { unitHash } from '../../hash';

export interface Building {
  /** Center x, a fraction of canvas width. */
  x: number;
  /** Width, a fraction of canvas width. */
  width: number;
  /** Top y, a fraction of canvas height. The building rises from the ground
   *  line (CITY.ground) up to here. */
  top: number;
}

// How many masses the skyline carries, and the salts their widths and heights
// draw from — distinct from the district salts, since the city is the scene's
// structure, not the estate's channel.
const COUNT = 15;
const SALTS = { width: 301, top: 302, gap: 303 };

// The tallest and shortest a mass reaches, as fractions of canvas height. The
// variation is what reads as a skyline rather than a wall.
const TOP_MIN = 0.22;
const TOP_MAX = 0.6;

/** The city's buildings, laid across the canvas from a fixed seed. The gaps
 *  are small, so the city reads as one skyline; the whole is normalized to
 *  span the width whatever the seeded gaps came to. */
export function cityBuildings(): Building[] {
  const raw: Building[] = [];
  let x = 0;
  for (let i = 0; i < COUNT; i++) {
    const width = 0.045 + 0.05 * unitHash(`building:${i}`, SALTS.width);
    const top = TOP_MIN + (TOP_MAX - TOP_MIN) * unitHash(`building:${i}`, SALTS.top);
    raw.push({ x: x + width / 2, width, top });
    x += width + 0.004 + 0.008 * unitHash(`building:${i}`, SALTS.gap);
  }
  // Normalize so the city spans the canvas regardless of the seeded gaps.
  const scale = 0.98 / x;
  return raw.map((b) => ({ x: b.x * scale, width: b.width * scale, top: b.top }));
}

/** The building at this x — the mass whose span holds it, or the nearest when
 *  the point falls in a gap. The placement reads the city through this, so a
 *  window always lands on a mass rather than floating in the sky. */
export function buildingAt(buildings: readonly Building[], x: number): Building {
  let best = buildings[0];
  let bestDist = Infinity;
  for (const b of buildings) {
    const half = b.width / 2;
    // Distance to the building's span, not its center: a point inside the span
    // reads as zero away from it.
    const dist = Math.max(0, Math.abs(x - b.x) - half);
    if (dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  return best;
}