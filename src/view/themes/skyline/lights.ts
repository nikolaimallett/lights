// How a window looks and moves. Brightness carries status and hue carries
// trend (UI.md); only real transitions animate. The windows are the estate read
// as a city — small lit rectangles on the dark masses — so a light that goes
// out leaves a cool ember its place stays findable (the ember rule).

import type { Entity, Status } from '../../../shared/model';
import { unitHash } from '../../hash';
import { LOOKS, SELECTION, WARM_TONES, type Look } from './theme';

// Bake sprites at 2x so the halos stay crisp on retina.
const SUPER = 2;
// A maintenance window breathes slowly — the breath *is* its status channel,
// not decoration.
const BREATH_MS = 4000;

const rgba = (rgb: readonly [number, number, number], alpha: number) =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

// Tight falloff: the glow hugs the window so neighbouring windows stay distinct
// instead of smearing together (the valley's bleed rule, read across town).
function haloStops(g: CanvasGradient, rgb: readonly [number, number, number], alpha: number) {
  g.addColorStop(0, rgba(rgb, alpha));
  g.addColorStop(0.45, rgba(rgb, alpha * 0.32));
  g.addColorStop(1, rgba(rgb, 0));
}

// Hue carries trend: warm reads as good, cold as bad. Lit statuses drift with
// their trend; an ember or a faint window already reads its own story.
export function warmthFor(entity: Entity): number {
  if (entity.status === 'down' || entity.status === 'unknown') return 0;
  const trend = entity.metrics?.trend ?? 0;
  return trend > 1 / 3 ? 1 : trend < -1 / 3 ? -1 : 0;
}

// A lit window's color temperature is a property of the fixture, picked
// deterministically from its id so the estate has texture instead of one bulb
// repeated. -1 means "no warm tone".
const WARM_SALT = 11;

function toneIndexFor(entity: Entity, status: Status): number {
  if (status !== 'up' && status !== 'pending' && status !== 'maintenance') return -1;
  const idx = Math.floor(unitHash(entity.id, WARM_SALT) * WARM_TONES.length);
  return Math.min(idx, WARM_TONES.length - 1);
}

function lightRgb(entity: Entity, status: Status): [number, number, number] {
  const tone = toneIndexFor(entity, status);
  return tone >= 0 ? [...WARM_TONES[tone]] : LOOKS[status].rgb;
}

function shiftHue(look: Look, warmth: number): Look {
  if (warmth === 0) return look;
  const [r, g, b] = look.rgb;
  return {
    ...look,
    rgb: [clamp(r + warmth * 16, 0, 255), clamp(g + warmth * 2, 0, 255), clamp(b - warmth * 24, 0, 255)],
  };
}

// The one-shot motion of a transition: blend from one status to the other,
// easing the settle. Each side keeps the window's own color temperature when
// it is lit.
export function transitionLook(
  entity: Entity,
  from: Status,
  to: Status,
  warmth: number,
  t: number,
): Look {
  const e = easeOutCubic(t);
  const fromRgb = lightRgb(entity, from);
  const toRgb = lightRgb(entity, to);
  const blended: Look = {
    rgb: [lerp(fromRgb[0], toRgb[0], e), lerp(fromRgb[1], toRgb[1], e), lerp(fromRgb[2], toRgb[2], e)],
    coreAlpha: lerp(LOOKS[from].coreAlpha, LOOKS[to].coreAlpha, e),
    haloAlpha: lerp(LOOKS[from].haloAlpha, LOOKS[to].haloAlpha, e),
    wide: lerp(LOOKS[from].wide, LOOKS[to].wide, e),
    tall: lerp(LOOKS[from].tall, LOOKS[to].tall, e),
    glow: lerp(LOOKS[from].glow, LOOKS[to].glow, e),
  };
  return shiftHue(blended, warmth);
}

// Pre-rendered windows: a frame is hundreds of drawImage calls instead of
// hundreds of freshly built gradients. The window is a small lit rectangle on
// its halo.
const sprites = new Map<string, { canvas: HTMLCanvasElement; look: Look }>();

function sprite(entity: Entity, warmth: number) {
  const status = entity.status;
  const key = `${status}:${warmth}:${toneIndexFor(entity, status)}`;
  const cached = sprites.get(key);
  if (cached) return cached;

  const look = shiftHue({ ...LOOKS[status], rgb: lightRgb(entity, status) }, warmth);
  const size = Math.ceil(look.glow * 2 * SUPER);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const c = size / 2;

  const glow = g.createRadialGradient(c, c, 0, c, c, c);
  haloStops(glow, look.rgb, look.haloAlpha);
  g.fillStyle = glow;
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.fill();

  // The window itself: a small rectangle, the estate read as a city.
  const wide = look.wide * SUPER;
  const tall = look.tall * SUPER;
  g.fillStyle = rgba(look.rgb, look.coreAlpha);
  g.fillRect(c - wide / 2, c - tall / 2, wide, tall);

  const entry = { canvas, look };
  sprites.set(key, entry);
  return entry;
}

// Atmospheric shimmer: the city's windows waver faintly, the way distant lights
// do. It's texture — part of how a lit window is drawn — not a signal.
const TWINKLE_AMPLITUDE = 0.05;

function twinkle(entity: Entity, now: number): number {
  const phase = unitHash(entity.id, 23) * Math.PI * 2;
  const t = now / 1000;
  const wave = Math.sin(t * 2.6 + phase) * 0.6 + Math.sin(t * 3.9 + phase * 1.7) * 0.4;
  return 1 - TWINKLE_AMPLITUDE * (0.5 - 0.5 * wave);
}

export function drawStatic(ctx: CanvasRenderingContext2D, x: number, y: number, entity: Entity, now: number) {
  const { canvas, look } = sprite(entity, warmthFor(entity));
  let alpha = 1;
  if (entity.status === 'maintenance') {
    alpha = 0.72 + 0.28 * Math.sin((now * Math.PI * 2) / BREATH_MS);
  }
  // Lit windows shimmer faintly; an ember or a faint window holds still.
  if (entity.status !== 'down' && entity.status !== 'unknown') {
    alpha *= twinkle(entity, now);
  }
  ctx.globalAlpha = alpha;
  ctx.drawImage(canvas, x - look.glow, y - look.glow, look.glow * 2, look.glow * 2);
  ctx.globalAlpha = 1;
}

// The selected window is marked, not changed: a faint ring outside the halo.
// The halo and the window stay as they were, so status and trend keep reading.
export function drawSelectionRing(ctx: CanvasRenderingContext2D, x: number, y: number, entity: Entity) {
  ctx.save();
  ctx.strokeStyle = rgba(SELECTION.rgb, SELECTION.alpha);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, LOOKS[entity.status].glow + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// Animating windows are few at a time, so a fresh gradient per frame is fine —
// and it keeps the in-flight blend smooth.
export function drawAnimated(ctx: CanvasRenderingContext2D, x: number, y: number, look: Look) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, look.glow);
  haloStops(glow, look.rgb, look.haloAlpha);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, look.glow, 0, Math.PI * 2);
  ctx.fill();

  const wide = look.wide;
  const tall = look.tall;
  ctx.fillStyle = rgba(look.rgb, look.coreAlpha);
  ctx.fillRect(x - wide / 2, y - tall / 2, wide, tall);
}