// The aquarium: water, light, gravel, and flora. Every element here is the
// scene itself — a dim tank seen from the front — not decoration (UI.md).
// Caustics and the slow sway of kelp are texture in the shimmer's sense:
// part of how the scene is drawn, carrying no state and asking nothing of
// the estate.

import { unitHash } from '../../hash';
import { CAUSTICS, FLORA, SUBSTRATE, WATER } from './theme';

function drawWater(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const water = ctx.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, WATER.surface);
  water.addColorStop(0.55, WATER.mid);
  water.addColorStop(1, WATER.deep);
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, w, h);
}

// Light from the surface, drifting slowly — the tank's sky.
function drawCaustics(ctx: CanvasRenderingContext2D, w: number, h: number, now: number) {
  const t = now / 1000;
  const [r, g, b] = CAUSTICS.rgb;
  for (let i = 0; i < CAUSTICS.count; i++) {
    // Each patch drifts across the glass and wraps; the rates are slow.
    const cx = ((unitHash(`caustic:${i}`, 61) + t * 0.006) % 1.3 - 0.15) * w;
    const cy = (0.05 + 0.12 * unitHash(`caustic:${i}`, 62)) * h;
    const rx = (0.09 + 0.14 * unitHash(`caustic:${i}`, 63)) * w;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
    glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${CAUSTICS.alpha})`);
    glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, rx * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSubstrate(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const top = SUBSTRATE.top * h;
  const bed = ctx.createLinearGradient(0, top, 0, h);
  bed.addColorStop(0, SUBSTRATE.base);
  bed.addColorStop(1, SUBSTRATE.deep);
  ctx.fillStyle = bed;
  ctx.fillRect(0, top, w, h - top);

  // Gravel speckle, seeded — never a grid.
  const band = h - top;
  for (let i = 0; i < 240; i++) {
    const x = unitHash(`gravel:${i}`, 65) * w;
    const y = top + unitHash(`gravel:${i}`, 66) * band;
    const r = 0.5 + unitHash(`gravel:${i}`, 67) * 1.1;
    ctx.fillStyle = SUBSTRATE.gravel[i % SUBSTRATE.gravel.length];
    ctx.globalAlpha = 0.4 + 0.5 * unitHash(`gravel:${i}`, 68);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawRocks(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const top = SUBSTRATE.top * h;
  ctx.fillStyle = FLORA.rock;
  for (let i = 0; i < FLORA.rocks; i++) {
    const x = (0.08 + 0.84 * unitHash(`rock:${i}`, 71)) * w;
    const rx = (0.02 + 0.035 * unitHash(`rock:${i}`, 72)) * w;
    const ry = rx * (0.35 + 0.2 * unitHash(`rock:${i}`, 73));
    ctx.beginPath();
    ctx.ellipse(x, top + ry * 0.35, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
}

// Kelp in the water column, swaying a degree or two — texture, not signal.
function drawKelp(ctx: CanvasRenderingContext2D, w: number, h: number, now: number) {
  const t = now / 1000;
  const top = SUBSTRATE.top * h;
  ctx.lineCap = 'round';
  for (let i = 0; i < FLORA.kelp; i++) {
    const x = (0.06 + 0.88 * unitHash(`kelp:${i}`, 75)) * w;
    const height = (0.07 + 0.13 * unitHash(`kelp:${i}`, 76)) * h;
    const sway = Math.sin(t * 0.35 + unitHash(`kelp:${i}`, 77) * Math.PI * 2) * 2.2;
    ctx.strokeStyle = FLORA.kelpColor;
    ctx.lineWidth = 1.6 + 1.6 * unitHash(`kelp:${i}`, 78);
    ctx.beginPath();
    ctx.moveTo(x, top + 2);
    ctx.quadraticCurveTo(x + sway * 0.4, top - height * 0.55, x + sway, top - height);
    ctx.stroke();
  }
}

export function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, now: number) {
  drawWater(ctx, w, h);
  drawCaustics(ctx, w, h, now);
  drawSubstrate(ctx, w, h);
  drawRocks(ctx, w, h);
  drawKelp(ctx, w, h, now);
}

// Dark kelp at the glass — depth in front of the fish, the near ridge's
// tank equivalent.
export function drawForeground(ctx: CanvasRenderingContext2D, w: number, h: number, now: number) {
  const t = now / 1000;
  ctx.lineCap = 'round';
  for (let i = 0; i < FLORA.foreground; i++) {
    const x = (0.1 + 0.8 * unitHash(`front-kelp:${i}`, 81)) * w;
    const height = (0.1 + 0.1 * unitHash(`front-kelp:${i}`, 82)) * h;
    const sway = Math.sin(t * 0.3 + unitHash(`front-kelp:${i}`, 83) * Math.PI * 2) * 3;
    ctx.strokeStyle = FLORA.silhouette;
    ctx.lineWidth = 3 + 2.5 * unitHash(`front-kelp:${i}`, 84);
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.quadraticCurveTo(x + sway * 0.4, h - height * 0.55, x + sway, h - height);
    ctx.stroke();
  }
}