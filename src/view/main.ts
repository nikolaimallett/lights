// The estate, live: a world store fed by the stream, drawn as a scene.
// Which scene is the theme's business (UI.md); this file stays theme-agnostic.

import type { Entity, Event, Status } from '../shared/model';
import { createWorld } from './world';
import { resolveTheme, type Placed, type Transition } from './themes';
import { initKiosk, isKiosk } from './kiosk';
import { drawHover, drawPanel } from './detail';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const ctx = canvas?.getContext('2d');

const world = createWorld();
const theme = resolveTheme(new URLSearchParams(location.search));

// One-shot motion: only real transitions animate (UI.md). Each in-flight
// transition is handed to the theme, which renders its own blend, once.
const ANIM_MS = 900;
const animations = new Map<string, { from: Status; to: Status; start: number }>();

// The quiet readout (flows.md 0.3.0): what the pointer hovers, what a click
// pinned and where. Kiosk mode asks for none of it.
let pointer: { x: number; y: number } | null = null;
let hovered: Entity | null = null;
let pinned: { id: string; x: number; y: number } | null = null;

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

// The readout: hover names the light under the pointer, a click pins its
// readout, and both retreat when not in use — the wall never asks (flows.md).
function drawDetail(ctx: CanvasRenderingContext2D, placed: Placed[], w: number, h: number) {
  if (isKiosk()) {
    hovered = null;
    pinned = null;
    return;
  }
  hovered = pointer && theme.hitTest ? theme.hitTest(pointer.x, pointer.y, placed, w, h) : null;
  if (pinned) {
    const entity = world.entities.get(pinned.id);
    if (!entity) {
      // The light left the world; the readout retreats with it.
      pinned = null;
    } else {
      // The scene marks the light it selected — the ring first, then the
      // readout on top of everything.
      const pin = pinned;
      const at = placed.find((p) => p.entity.id === pin.id);
      if (at) theme.drawSelection?.(ctx, at.x * w, at.y * h, entity);
      drawPanel(ctx, entity, pin.x, pin.y, w, h);
    }
  }
  if (pointer && hovered && hovered.id !== pinned?.id) {
    drawHover(ctx, hovered, pointer.x, pointer.y, w, h);
  }
}

function draw(now: number) {
  if (!canvas || !ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  theme.drawBackdrop(ctx, w, h, now);
  // The roads read the traffic the world carries, when the scene has roads and
  // the estate reads any traffic — the density is the data's (flows.md).
  if (world.traffic) theme.drawTraffic?.(ctx, w, h, world.traffic, now);
  const placed = theme.place([...world.entities.values()]);
  for (const { entity, x, y } of placed) {
    theme.drawEntity(ctx, x * w, y * h, entity, now, activeAnim(entity, now), w, h);
  }
  theme.drawForeground(ctx, w, h, now);
  drawDetail(ctx, placed, w, h);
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
// A dead session fails the stream for good: a non-200 answer ends an
// EventSource and the browser never reconnects (HTML spec). Reload so the
// gate signs the wall back in and onto its own URL again (design.md §Auth).
// The marker keeps a browser that will not keep the cookie from looping
// through the dance forever; the first snapshot clears it, so the next dead
// session still earns its reload.
const RELOGIN = 'lights:relogin';
stream.addEventListener('snapshot', (event) => {
  world.applySnapshot(JSON.parse((event as MessageEvent<string>).data));
  sessionStorage.removeItem(RELOGIN);
});
stream.addEventListener('transition', (event) => {
  const applied = world.applyEvent(JSON.parse((event as MessageEvent<string>).data) as Event);
  if (applied) registerAnimation(applied);
});
stream.addEventListener('error', () => {
  if (stream.readyState !== EventSource.CLOSED) return;
  if (sessionStorage.getItem(RELOGIN) !== null) return;
  sessionStorage.setItem(RELOGIN, '1');
  location.reload();
});

window.addEventListener('resize', fit);
fit();
requestAnimationFrame(frame);
initKiosk();

// The readout's hands: the pointer names, a click pins, Esc and a click
// elsewhere let go. Kiosk mode asks for none of it (flows.md).
canvas?.addEventListener('pointermove', (event) => {
  pointer = { x: event.clientX, y: event.clientY };
});
canvas?.addEventListener('pointerleave', () => {
  pointer = null;
});
canvas?.addEventListener('click', (event) => {
  if (isKiosk()) return;
  pinned = hovered ? { id: hovered.id, x: event.clientX, y: event.clientY } : null;
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') pinned = null;
});