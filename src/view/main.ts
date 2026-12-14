// The estate, live: a world store fed by the stream, drawn as a scene.
// Which scene is the theme's business (UI.md); this file stays theme-agnostic.

import type { Entity, Event, Status } from '../shared/model';
import { createWorld } from './world';
import { resolveTheme, type Transition } from './themes';
import { initKiosk } from './kiosk';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const ctx = canvas?.getContext('2d');

const world = createWorld();
const theme = resolveTheme(new URLSearchParams(location.search));

// One-shot motion: only real transitions animate (UI.md). Each in-flight
// transition is handed to the theme, which renders its own blend, once.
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

function activeAnim(entity: Entity, now: number): Transition | null {
  const anim = animations.get(entity.id);
  if (!anim) return null;
  const t = (now - anim.start) / ANIM_MS;
  if (t >= 1) return null;
  return { from: anim.from, to: anim.to, t };
}

function draw(now: number) {
  if (!canvas || !ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  theme.drawBackdrop(ctx, w, h, now);
  for (const { entity, x, y } of theme.place([...world.entities.values()])) {
    theme.drawEntity(ctx, x * w, y * h, entity, now, activeAnim(entity, now), w, h);
  }
  theme.drawForeground(ctx, w, h, now);
}

// Render loop: the scene is alive — fish swim, water moves — so it redraws
// every frame. There is no idle.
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