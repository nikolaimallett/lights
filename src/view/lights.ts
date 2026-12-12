// How a light looks and moves. Brightness carries status and hue carries
// trend (UI.md); only real transitions animate.

import type { Entity, Status } from '../shared/model';
import { LOOKS, type Look } from './theme';

// Bake sprites at 2x so halos stay crisp on retina.
const SUPER = 2;
// A maintenance light breathes slowly — the breath *is* its status channel,
// not decoration.
const BREATH_MS = 4000;

const rgba = (rgb: readonly [number, number, number], alpha: number) =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

// Hue carries trend: warm reads as good, cold as bad. Lit statuses drift with
// their trend; an ember or a faint light already reads its own story.
export function warmthFor(entity: Entity): number {
  if (entity.status === 'down' || entity.status === 'unknown') return 0;
  const trend = entity.metrics?.trend ?? 0;
  return trend > 1 / 3 ? 1 : trend < -1 / 3 ? -1 : 0;
}

function shiftHue(look: Look, warmth: number): Look {
  if (warmth === 0) return look;
  const [r, g, b] = look.rgb;
  return {
    ...look,
    rgb: [
      clamp(r + warmth * 16, 0, 255),
      clamp(g + warmth * 2, 0, 255),
      clamp(b - warmth * 24, 0, 255),
    ],
  };
}

export function lookFor(entity: Entity): Look {
  return shiftHue(LOOKS[entity.status], warmthFor(entity));
}

// The one-shot motion of a transition: blend from one status to the other.
export function transitionLook(from: Status, to: Status, warmth: number, t: number): Look {
  const blended: Look = {
    rgb: [
      lerp(LOOKS[from].rgb[0], LOOKS[to].rgb[0], t),
      lerp(LOOKS[from].rgb[1], LOOKS[to].rgb[1], t),
      lerp(LOOKS[from].rgb[2], LOOKS[to].rgb[2], t),
    ],
    coreAlpha: lerp(LOOKS[from].coreAlpha, LOOKS[to].coreAlpha, t),
    haloAlpha: lerp(LOOKS[from].haloAlpha, LOOKS[to].haloAlpha, t),
    dot: lerp(LOOKS[from].dot, LOOKS[to].dot, t),
    glow: lerp(LOOKS[from].glow, LOOKS[to].glow, t),
  };
  return shiftHue(blended, warmth);
}

// Pre-rendered halos: a frame is hundreds of drawImage calls instead of
// hundreds of freshly built radial gradients.
const sprites = new Map<string, { canvas: HTMLCanvasElement; look: Look }>();

function sprite(status: Status, warmth: number) {
  const key = `${status}:${warmth}`;
  const cached = sprites.get(key);
  if (cached) return cached;

  const look = shiftHue(LOOKS[status], warmth);
  const size = Math.ceil(look.glow * 2 * SUPER);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const c = size / 2;

  const glow = g.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, rgba(look.rgb, look.haloAlpha));
  glow.addColorStop(1, rgba(look.rgb, 0));
  g.fillStyle = glow;
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = rgba(look.rgb, look.coreAlpha);
  g.beginPath();
  g.arc(c, c, look.dot * SUPER, 0, Math.PI * 2);
  g.fill();

  const entry = { canvas, look };
  sprites.set(key, entry);
  return entry;
}

export function drawStatic(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  entity: Entity,
  now: number,
) {
  const { canvas, look } = sprite(entity.status, warmthFor(entity));
  const alpha =
    entity.status === 'maintenance'
      ? 0.72 + 0.28 * Math.sin((now * Math.PI * 2) / BREATH_MS)
      : 1;
  ctx.globalAlpha = alpha;
  ctx.drawImage(canvas, x - look.glow, y - look.glow, look.glow * 2, look.glow * 2);
  ctx.globalAlpha = 1;
}

// Animating lights are few at a time, so a fresh gradient per frame is fine —
// and it keeps the in-flight blend smooth.
export function drawAnimated(ctx: CanvasRenderingContext2D, x: number, y: number, look: Look) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, look.glow);
  glow.addColorStop(0, rgba(look.rgb, look.haloAlpha));
  glow.addColorStop(1, rgba(look.rgb, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, look.glow, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rgba(look.rgb, look.coreAlpha);
  ctx.beginPath();
  ctx.arc(x, y, look.dot, 0, Math.PI * 2);
  ctx.fill();
}