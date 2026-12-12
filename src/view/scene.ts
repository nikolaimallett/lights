// The landscape: sky and ridges. Every element here is the scene itself — a
// night valley seen from a ridge — not decoration (UI.md).

import { RIDGES, SKY, TERRAIN, type Ridge } from './theme';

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

export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.5);
  sky.addColorStop(0, SKY.top);
  sky.addColorStop(1, SKY.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
}

export function drawFarRidge(ctx: CanvasRenderingContext2D, w: number, h: number) {
  fillRidge(ctx, w, h, TERRAIN.far, RIDGES.far);
}

export function drawNearRidge(ctx: CanvasRenderingContext2D, w: number, h: number) {
  fillRidge(ctx, w, h, TERRAIN.near, RIDGES.near);
}