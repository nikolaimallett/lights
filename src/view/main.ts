// The estate, live: a world store fed by the stream, drawn on a render loop.
// The landscape and transition animation land in later phases; placement here
// is a provisional deterministic scatter so a full estate stays legible.

import type { Entity, Status } from '../shared/model';
import { createWorld } from './world';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const ctx = canvas?.getContext('2d');

const world = createWorld();

// Provisional encoding: brightness carries status (UI.md). Warm means lit; a
// light that goes out leaves a cool ember so its place stays findable.
const LOOK: Record<Status, { core: string; dot: number; halo: string; glow: number }> = {
  up: { core: '#ffcf99', dot: 1.7, halo: 'rgba(255, 187, 102, 0.5)', glow: 9 },
  pending: { core: 'rgba(255, 207, 153, 0.6)', dot: 1.3, halo: 'rgba(255, 187, 102, 0.16)', glow: 6 },
  maintenance: { core: 'rgba(255, 214, 160, 0.85)', dot: 1.4, halo: 'rgba(255, 187, 102, 0.3)', glow: 7 },
  down: { core: 'rgba(168, 182, 204, 0.7)', dot: 1.2, halo: 'rgba(140, 155, 180, 0.12)', glow: 5 },
  unknown: { core: 'rgba(190, 185, 170, 0.35)', dot: 1.1, halo: 'rgba(190, 185, 170, 0.05)', glow: 4 },
};

// Provisional placement: a band per source, deterministic from the entity id.
// Theme-tied procedural placement replaces this later.
function unitHash(text: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

function place(entities: Entity[]): Array<{ entity: Entity; x: number; y: number }> {
  const sources = [...new Set(entities.map((e) => e.source))];
  const index = new Map(sources.map((source, i) => [source, i]));
  const band = 0.9 / Math.max(sources.length, 1);
  return entities.map((entity) => {
    const i = index.get(entity.source) ?? 0;
    return {
      entity,
      x: 0.05 + band * (i + unitHash(entity.id, 1)),
      y: 0.4 + 0.28 * unitHash(entity.id, 2),
    };
  });
}

function draw() {
  if (!canvas || !ctx) return;
  const entities = [...world.entities.values()];
  if (entities.length === 0) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  for (const { entity, x, y } of place(entities)) {
    light(ctx, x * w, y * h, LOOK[entity.status]);
  }
}

function light(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  look: (typeof LOOK)[Status],
) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, look.glow);
  glow.addColorStop(0, look.halo);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, look.glow, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = look.core;
  ctx.beginPath();
  ctx.arc(x, y, look.dot, 0, Math.PI * 2);
  ctx.fill();
}

// Render loop: v1 motion is event-driven, so this idles until the world
// changes; time-based animation will ride the same loop.
let needsDraw = false;
function invalidate() {
  needsDraw = true;
}

function frame() {
  if (needsDraw) {
    needsDraw = false;
    draw();
  }
  requestAnimationFrame(frame);
}

function fit() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  invalidate();
}

const stream = new EventSource('/stream');
stream.addEventListener('snapshot', (event) => {
  world.applySnapshot(JSON.parse((event as MessageEvent<string>).data));
});
stream.addEventListener('transition', (event) => {
  world.applyEvent(JSON.parse((event as MessageEvent<string>).data));
});

world.subscribe(invalidate);
window.addEventListener('resize', fit);
fit();
requestAnimationFrame(frame);