// The landscape: sky, weather, and ridges. Every element here is the scene
// itself — a night valley seen from a ridge — not decoration (UI.md). The sky
// follows the clock, the season follows the calendar, and the weather follows
// the season: every environmental element is motivated, never atmosphere for
// its own sake.

import { unitHash } from '../../hash';
import type { Environment, Season } from '../../environment';
import { RIDGES, SEASON_TINT, SKY_KEYS, TERRAIN, type Ridge } from './theme';

function ridgeY(xFrac: number, h: number, ridge: Ridge): number {
  let y = ridge.base * h;
  for (const [amplitude, frequency, phase] of ridge.waves) {
    y += amplitude * h * Math.sin(xFrac * frequency * Math.PI * 2 + phase);
  }
  return y;
}

function fillRidge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ridge: Ridge,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, h);
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const xFrac = i / steps;
    ctx.lineTo(xFrac * w, ridgeY(xFrac, h, ridge));
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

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
  season: Season,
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
function skyAt(hour: number, season: Season): { top: string; horizon: string } {
  const keys = SKY_KEYS;
  // The keyframe the hour has most recently passed; the next one is whichever
  // follows, wrapping past midnight back to the first.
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

export function drawSky(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  env: Environment,
) {
  const { top, horizon } = skyAt(env.hour, env.season);
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.5);
  sky.addColorStop(0, top);
  sky.addColorStop(1, horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
}

export function drawFarRidge(ctx: CanvasRenderingContext2D, w: number, h: number) {
  fillRidge(ctx, w, h, TERRAIN.far, RIDGES.far);
}

export function drawNearRidge(ctx: CanvasRenderingContext2D, w: number, h: number) {
  fillRidge(ctx, w, h, TERRAIN.near, RIDGES.near);
}

// Snow in the winter air — the weather follows the season (UI.md). It is
// texture in the shimmer's sense: part of how the scene is drawn, carrying no
// state and asking nothing of the estate. Every flake is seeded from its
// index, so the snow is stable across reloads and never repeats a pattern.
const FLAKES = 110;

export function drawSnow(ctx: CanvasRenderingContext2D, w: number, h: number, now: number) {
  const t = now / 1000;
  ctx.fillStyle = '#dde6f0';
  for (let i = 0; i < FLAKES; i++) {
    const seed = unitHash(`snow:${i}`, 91);
    const fall = 16 + 34 * unitHash(`snow:${i}`, 92);
    const drift = 6 + 10 * unitHash(`snow:${i}`, 93);
    const radius = 0.7 + 1.3 * unitHash(`snow:${i}`, 94);
    // Each flake falls at its own rate and sways a little, wrapping top to
    // bottom; the +w keeps the sway from wrapping it off the left edge.
    const y = ((seed * (h + 24) + t * fall) % (h + 24)) - 12;
    const x = (seed * w + Math.sin(t * 0.4 + i * 1.7) * drift + w) % w;
    ctx.globalAlpha = 0.35 + 0.45 * unitHash(`snow:${i}`, 95);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}