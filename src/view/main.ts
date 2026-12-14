// The estate, live: a world store fed by the stream, drawn as a landscape.

import type { Entity, Event, Status } from '../shared/model';
import { createWorld } from './world';
import { place } from './placement';
import { drawFarRidge, drawNearRidge, drawSky } from './scene';
import { drawAnimated, drawStatic, transitionLook, warmthFor } from './lights';
import type { Look } from './theme';
import { initKiosk } from './kiosk';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const ctx = canvas?.getContext('2d');

const world = createWorld();

// One-shot motion: only real transitions animate (UI.md). Each in-flight
// transition blends its light from one status to the other, once.
const ANIM_MS = 900;
const animations = new Map<string, { from: Status; to: Status; start: number }>();

function registerAnimation(event: Event) {
  animations.set(event.entityId, { from: event.from, to: event.to, start: performance.now() });
}

function prune(now: number) {
  for (const [id, anim] of animations) {
    if (now - anim.start >= ANIM_MS || !world.entities.has(id)) animations.delete(id);
  }
}

function activeLook(entity: Entity, now: number): Look | null {
  const anim = animations.get(entity.id);
  if (!anim) return null;
  const t = (now - anim.start) / ANIM_MS;
  if (t >= 1) return null;
  return transitionLook(entity, anim.from, anim.to, warmthFor(entity), t);
}

function draw(now: number) {
  if (!canvas || !ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  drawSky(ctx, w, h);
  drawFarRidge(ctx, w, h);

  for (const { entity, x, y } of place([...world.entities.values()])) {
    const px = x * w;
    const py = y * h;
    const anim = activeLook(entity, now);
    if (anim) {
      drawAnimated(ctx, px, py, anim);
    } else {
      drawStatic(ctx, px, py, entity, now);
    }
  }

  drawNearRidge(ctx, w, h);
}

// Render loop: the scene is alive — lit lights shimmer — so it redraws every
// frame. There is no idle.
function frame(now: number) {
  prune(now);
  draw(now);
  requestAnimationFrame(frame);
}

function fit() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
}

const stream = new EventSource('/stream');
stream.addEventListener('snapshot', (event) => {
  world.applySnapshot(JSON.parse((event as MessageEvent<string>).data));
});
stream.addEventListener('transition', (event) => {
  const applied = world.applyEvent(JSON.parse((event as MessageEvent<string>).data) as Event);
  if (applied) registerAnimation(applied);
});

window.addEventListener('resize', fit);
fit();
requestAnimationFrame(frame);
initKiosk();