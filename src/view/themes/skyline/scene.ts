// The landscape: the sky, the city's masses, and the street. Every element
// here is the scene itself — a night city seen from across the water — not
// decoration (UI.md). The sky follows the clock and the season follows the
// calendar, the way the valley's does: every environmental element is
// motivated, never atmosphere for its own sake.

import type { Environment } from '../../environment';
import { cityBuildings } from './cityscape';
import { CITY, SEASON_TINT, SKY_KEYS, type SkyStop } from './theme';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp255 = (v: number) => Math.min(255, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => t * t * (3 - 2 * t);

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function tint(
  rgb: readonly [number, number, number],
  season: Environment['season'],
): [number, number, number] {
  const [dr, dg, db] = SEASON_TINT[season];
  return [clamp255(rgb[0] + dr), clamp255(rgb[1] + dg), clamp255(rgb[2] + db)];
}

const css = ([r, g, b]: readonly [number, number, number]) =>
  `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;

// The sky at an hour: interpolate between the two keyframes the hour falls
// between (wrapping past midnight), ease the blend so the sky drifts rather
// than jumps, and lay the season's tint over it. Pure, so a frame reads one
// honest sky.
function skyAt(hour: number, season: Environment['season']): { top: string; horizon: string } {
  const keys: readonly SkyStop[] = SKY_KEYS;
  let i = 0;
  for (let k = 0; k < keys.length; k++) {
    if (keys[k].hour <= hour) i = k;
  }
  const prev = keys[i];
  const wraps = i === keys.length - 1;
  const next = wraps ? keys[0] : keys[i + 1];
  const nextHour = wraps ? keys[0].hour + 24 : next.hour;
  const t = smoothstep(clamp01((hour - prev.hour) / (nextHour - prev.hour)));
  return {
    top: css(tint(lerpRgb(prev.top, next.top, t), season)),
    horizon: css(tint(lerpRgb(prev.horizon, next.horizon, t), season)),
  };
}

export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, env: Environment) {
  const { top, horizon } = skyAt(env.hour, env.season);
  const sky = ctx.createLinearGradient(0, 0, 0, h * CITY.ground);
  sky.addColorStop(0, top);
  sky.addColorStop(1, horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
}

// The city's masses: dark slabs rising from the ground line, their tops the
// only variation. The windows are drawn over them by the placement; the masses
// themselves carry no state.
export function drawCity(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const ground = CITY.ground * h;
  ctx.fillStyle = CITY.silhouette;
  for (const b of cityBuildings()) {
    const bx = b.x * w;
    const bw = b.width * w;
    const by = b.top * h;
    ctx.fillRect(bx - bw / 2, by, bw, ground - by);
  }
}

// The street: the dark band below the ground line where the traffic runs. It
// is structure — the road the traffic reads — and carries no state of its
// own.
export function drawStreet(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const top = CITY.ground * h;
  const band = CITY.street * h;
  ctx.fillStyle = CITY.streetColor;
  ctx.fillRect(0, top, w, band);
  // A faint lane line down the middle, so the two-way read is there even
  // before the traffic is.
  ctx.fillStyle = CITY.lane;
  ctx.fillRect(0, top + band / 2 - 0.5, w, 1);
}

// The skyline has no near ridge to draw in front — the city is the whole
// frame — so the foreground is the street's near edge, a dark lip that grounds
// the scene.
export function drawForeground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const top = (CITY.ground + CITY.street) * h;
  ctx.fillStyle = CITY.silhouette;
  ctx.fillRect(0, top, w, h - top);
}