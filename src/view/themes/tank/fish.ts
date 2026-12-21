// How a fish looks and moves. Species answer to the monitor type (probe);
// coloration is the individual's, drawn from its id, and means nothing; swim
// speed is the trend channel — a degrading estate swims slower than the
// species' typical pace. Only real transitions animate: a death flips and
// sinks to the gravel, a recovery rights itself, a fry grows into an adult.

import type { Entity, Status } from '../../../shared/model';
import { unitHash } from '../../hash';
import { SELECTION, SPEED, SPECIES, SUBSTRATE, WATER_COLUMN, type Species } from './theme';
import { schoolHome, schoolOf } from './schooling';
import { shelterFor } from './shelter';
import type { Transition } from '..';

// Bake sprites at 2x so bodies stay crisp on retina.
const SUPER = 2;
// A maintenance fish breathes slowly — the breath *is* its status channel,
// not decoration.
const BREATH_MS = 4000;
// How far a fish wanders from home before it turns back, px — bounded so the
// districts stay readable.
const ROAM = 44;
// Posture-relative paces, as a fraction of the species' typical.
const FRY_PACE = 0.4;
const REST_PACE = 0.18;
const VEILED_PACE = 0.35;
const FRY_SCALE = 0.6;
// How far a sick fish is held off upright, rad — between an upright swim (0)
// and a belly-up death (π): still swimming, but lit-but-unwell reads in the
// hold rather than in the pace (which is the trend channel's).
const SICK_DROOP = 0.55;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const rgba = (rgb: readonly [number, number, number], alpha: number) =>
  `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;

const shaded = (rgb: readonly [number, number, number], k: number) =>
  rgb.map((c) => clamp(c * k, 0, 255)) as [number, number, number];

const tinted = (
  rgb: readonly [number, number, number],
  target: readonly [number, number, number],
  k: number,
): [number, number, number] => [
  lerp(rgb[0], target[0], k),
  lerp(rgb[1], target[1], k),
  lerp(rgb[2], target[2], k),
];

// An individual fish: species from its probe, everything else from its id —
// coloration that looks random, correlates with nothing, and survives the
// kiosk's gentle reloads.
export interface Individual {
  species: Species;
  tone: readonly [number, number, number];
  /** Pattern seed: where speckles, bars, or marbling land. */
  pattern: number;
  /** Size jitter, ±10% around the species' length. */
  scale: number;
  /** Wander phase, so the school doesn't turn in unison. */
  phase: number;
}

const SALTS = { tone: 31, pattern: 37, scale: 41, phase: 43, facing: 47, heading: 48, beat: 49 };

export function individualFor(entity: Entity): Individual {
  // An entity without a probe reads as the most basic check — a guppy.
  const species = SPECIES[entity.probe ?? 'ping'];
  const tones = species.tones;
  const tone = tones[
    Math.min(Math.floor(unitHash(entity.id, SALTS.tone) * tones.length), tones.length - 1)
  ];
  return {
    species,
    tone,
    pattern: unitHash(entity.id, SALTS.pattern),
    scale: 0.9 + 0.2 * unitHash(entity.id, SALTS.scale),
    phase: unitHash(entity.id, SALTS.phase) * Math.PI * 2,
  };
}

export type Posture = 'swim' | 'fry' | 'rest' | 'sick' | 'dead' | 'veiled';

export function postureFor(status: Status): Posture {
  switch (status) {
    case 'up':
      return 'swim';
    case 'pending':
      return 'fry';
    case 'maintenance':
      return 'rest';
    case 'degraded':
      return 'sick';
    case 'down':
      return 'dead';
    case 'unknown':
      return 'veiled';
  }
}

// Swim speed is the trend channel: degrading (trend < 0) pulls the fish below
// its species' typical pace, improving lifts it a little. A living fish never
// stops and never teleports.
export function swimSpeed(entity: Entity, ind: Individual): number {
  const trend = entity.metrics?.trend ?? 0;
  const factor = clamp(1 + SPEED.trendGain * trend, SPEED.floor, SPEED.ceiling);
  return ind.species.pace * factor;
}

// Per-fish motion, integrated frame to frame: fish actually swim, at a pace
// the estate sets. Home is the placed point; the offset keeps the wander
// bounded so districts stay readable.
interface Swimmer {
  dx: number;
  dy: number;
  heading: number;
  /** Tail-beat phase, rad. */
  beat: number;
  facing: number;
  last: number;
}

const swimmers = new Map<string, Swimmer>();

// Where each fish was last drawn, px. A school travels away from its placed
// points, so the tank names a fish where it swims, not where it lives
// (flows.md 0.3.0).
const drawn = new Map<string, { x: number; y: number }>();

/** Where a fish was last drawn, px — undefined before its first frame. */
export function drawnAt(id: string): { x: number; y: number } | undefined {
  return drawn.get(id);
}

// The selected fish is marked where it swims, not where it lives: a faint
// ring that follows the swim. The body is untouched, so coloration and
// posture keep reading.
export function drawSelectionRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  entity: Entity,
) {
  const at = drawn.get(entity.id) ?? { x, y };
  const ind = individualFor(entity);
  ctx.save();
  ctx.strokeStyle = rgba(SELECTION.rgb, SELECTION.alpha);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(at.x, at.y, ind.species.length * ind.scale * 0.8 + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// One rendered moment of a fish: where it is, how it's held, how fast it
// beats. Status sets the posture; trend bends the pace; the id sets the
// individual.
interface Frame {
  x: number;
  y: number;
  /** 0 upright, π belly-up. */
  roll: number;
  scale: number;
  alpha: number;
  /** Swim speed, px/s — drives the tail beat. 0 for the dead. */
  speed: number;
  /** 0 clear, 1 behind frosted glass. */
  veil: number;
  facing: number;
}

function anchorFor(posture: Posture, x: number, y: number, h: number) {
  if (posture === 'fry') {
    // A fry hovers near the surface.
    const band = (WATER_COLUMN.bottom - WATER_COLUMN.top) * h;
    return { x, y: WATER_COLUMN.top * h + 0.08 * band };
  }
  return { x, y };
}

function steadySpeed(entity: Entity, ind: Individual, posture: Posture): number {
  switch (posture) {
    case 'swim':
      return swimSpeed(entity, ind);
    case 'sick':
      // A sick fish keeps its species' pace — the droop carries the status,
      // the pace stays the trend channel's.
      return swimSpeed(entity, ind);
    case 'fry':
      return ind.species.pace * FRY_PACE;
    case 'rest':
      return ind.species.pace * REST_PACE;
    case 'veiled':
      return ind.species.pace * VEILED_PACE;
    case 'dead':
      return 0;
  }
}

function swimmerFor(entity: Entity, ind: Individual, speed: number, now: number): Swimmer {
  let s = swimmers.get(entity.id);
  if (!s) {
    const dir = unitHash(entity.id, SALTS.facing) < 0.5 ? -1 : 1;
    s = {
      dx: 0,
      dy: 0,
      heading: (dir < 0 ? Math.PI : 0) + (unitHash(entity.id, SALTS.heading) - 0.5) * 0.9,
      beat: unitHash(entity.id, SALTS.beat) * Math.PI * 2,
      facing: dir,
      last: now,
    };
    swimmers.set(entity.id, s);
  }
  const dt = clamp((now - s.last) / 1000, 0, 0.1);
  s.last = now;

  if (speed > 0 && dt > 0) {
    const t = now / 1000;
    // A slow seeded turn, so fish don't cruise in straight lines.
    const turn =
      Math.sin(t * 0.31 + ind.phase) * 0.55 + Math.sin(t * 0.17 + ind.phase * 1.7) * 0.35;
    s.heading += turn * dt * 0.8;
    // A gentle bias toward horizontal — fish read as fish.
    const horizontal = Math.cos(s.heading) >= 0 ? 0 : Math.PI;
    s.heading += wrapAngle(horizontal - s.heading) * Math.min(1, dt * 0.1);
    // Swim.
    s.dx += Math.cos(s.heading) * speed * dt;
    s.dy += Math.sin(s.heading) * speed * dt;
    // A spring home keeps the wander bounded and the districts readable.
    const dist = Math.hypot(s.dx, s.dy);
    if (dist > ROAM) {
      const back = Math.atan2(-s.dy, -s.dx);
      s.heading += wrapAngle(back - s.heading) * Math.min(1, dt * 1.4);
      const soften = 1 - Math.min(0.9, ((dist - ROAM) / dist) * dt * 4);
      s.dx *= soften;
      s.dy *= soften;
    }
    // Turn over when the heading carries the fish the other way, with
    // enough hysteresis that a near-still fish doesn't flicker.
    const dir = Math.cos(s.heading);
    if (dir * s.facing < -0.25) s.facing = dir >= 0 ? 1 : -1;
    // The tail beats at a rate the pace sets — body-lengths per second, so a
    // big slow fish still beats rather than freezing; the floor keeps the
    // slowest postures (rest, veiled) alive.
    s.beat += dt * Math.PI * 2 * clamp((1.4 * speed) / ind.species.length, 0.7, 5);
  }
  return s;
}

function postureFrame(
  entity: Entity,
  ind: Individual,
  posture: Posture,
  s: Swimmer,
  x: number,
  y: number,
  h: number,
  now: number,
  home: { x: number; y: number },
  shelter: { x: number; y: number },
): Frame {
  switch (posture) {
    case 'swim':
      // Related fish swim together: a swim posture rides its school, while the
      // other postures keep their own address.
      return {
        x: home.x + s.dx,
        y: home.y + s.dy,
        roll: 0,
        scale: ind.scale,
        alpha: 1,
        speed: swimSpeed(entity, ind),
        veil: 0,
        facing: s.facing,
      };
    case 'sick':
      // A sick fish still swims and still rides its school — it is running —
      // but it is held at a droop, the posture channel's reading of lit-but-
      // unwell. The dead leave the school for the gravel; the sick do not.
      return {
        x: home.x + s.dx,
        y: home.y + s.dy,
        roll: SICK_DROOP,
        scale: ind.scale,
        alpha: 1,
        speed: swimSpeed(entity, ind),
        veil: 0,
        facing: s.facing,
      };
    case 'fry': {
      const anchor = anchorFor('fry', x, y, h);
      return {
        x: anchor.x + s.dx,
        y: anchor.y + s.dy,
        roll: 0,
        scale: ind.scale * FRY_SCALE,
        alpha: 0.9,
        speed: ind.species.pace * FRY_PACE,
        veil: 0,
        facing: s.facing,
      };
    }
    case 'rest':
      // Intentional downtime reads as sheltering: the fish rests in or beside
      // the flora, and the breath pulse stays.
      return {
        x: shelter.x + s.dx,
        y: shelter.y + s.dy,
        roll: 0,
        scale: ind.scale,
        alpha: 0.72 + 0.28 * Math.sin((now * Math.PI * 2) / BREATH_MS),
        speed: ind.species.pace * REST_PACE,
        veil: 0,
        facing: s.facing,
      };
    case 'dead':
      // Belly-up on the gravel: the ember rule's tank equivalent — obviously
      // dead, never confused with a dim `up`.
      return {
        x: x + s.dx,
        y: SUBSTRATE.top * h - 2,
        roll: Math.PI,
        scale: ind.scale,
        alpha: 0.92,
        speed: 0,
        veil: 0,
        facing: s.facing,
      };
    case 'veiled':
      return {
        x: x + s.dx,
        y: y + s.dy,
        roll: 0,
        scale: ind.scale,
        alpha: 0.35,
        speed: ind.species.pace * VEILED_PACE,
        veil: 1,
        facing: s.facing,
      };
  }
}

function blendFrames(from: Frame, to: Frame, t: number): Frame {
  return {
    x: lerp(from.x, to.x, t),
    y: lerp(from.y, to.y, t),
    roll: lerp(from.roll, to.roll, t),
    scale: lerp(from.scale, to.scale, t),
    alpha: lerp(from.alpha, to.alpha, t),
    speed: lerp(from.speed, to.speed, t),
    veil: lerp(from.veil, to.veil, t),
    facing: to.facing,
  };
}

// Bodies are pre-rendered per fish — coloration is the individual's, so the
// cache key is the entity itself. Tails beat live: they ride swim speed.
const sprites = new Map<string, HTMLCanvasElement>();

function bodySprite(entity: Entity, ind: Individual): HTMLCanvasElement {
  const cached = sprites.get(entity.id);
  if (cached) return cached;

  const { species, tone, pattern } = ind;
  const len = species.length * ind.scale * SUPER;
  const hgt = len * species.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(len * 1.3);
  canvas.height = Math.ceil(hgt * 1.6 + SUPER * 2);
  const g = canvas.getContext('2d')!;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const rx = len / 2;
  const ry = hgt / 2;

  // The body.
  g.fillStyle = rgba(tone, 1);
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.fill();

  // Coloration, clipped to the body — the pattern's home, never its signal.
  g.save();
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.clip();
  if (species.pattern === 'speckle') {
    const n = 5 + Math.floor(pattern * 4);
    g.fillStyle = rgba(shaded(tone, 0.62), 0.5);
    for (let i = 0; i < n; i++) {
      const px = cx + (unitHash(entity.id, 100 + i) - 0.5) * len * 0.85;
      const py = cy + (unitHash(entity.id, 110 + i) - 0.5) * hgt * 0.8;
      const r = len * (0.04 + 0.05 * unitHash(entity.id, 120 + i));
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
    }
  } else if (species.pattern === 'bars') {
    const n = 3 + Math.floor(pattern * 2);
    g.fillStyle = rgba(shaded(tone, 0.6), 0.55);
    for (let i = 0; i < n; i++) {
      const px = cx + (unitHash(entity.id, 100 + i) - 0.5) * len * 0.8;
      const bw = len * (0.08 + 0.06 * unitHash(entity.id, 110 + i));
      g.fillRect(px - bw / 2, cy - ry, bw, hgt);
    }
  } else {
    const n = 2 + Math.floor(pattern * 3);
    for (let i = 0; i < n; i++) {
      const px = cx + (unitHash(entity.id, 100 + i) - 0.5) * len * 0.85;
      const py = cy + (unitHash(entity.id, 110 + i) - 0.5) * hgt * 0.85;
      const r = len * (0.1 + 0.12 * unitHash(entity.id, 120 + i));
      g.fillStyle = rgba(i % 2 ? shaded(tone, 1.35) : shaded(tone, 0.65), 0.4);
      g.beginPath();
      g.ellipse(px, py, r, r * 0.7, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // A pale belly — natural upright, and what reads belly-up when the fish
  // is rolled.
  g.fillStyle = rgba(tinted(tone, [238, 242, 238], 0.55), 0.5);
  g.beginPath();
  g.ellipse(cx, cy + ry * 0.35, rx * 0.75, ry * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // The eye.
  g.fillStyle = 'rgba(8, 12, 16, 0.9)';
  g.beginPath();
  g.arc(cx + rx * 0.55, cy - ry * 0.18, Math.max(0.9, len * 0.05), 0, Math.PI * 2);
  g.fill();

  sprites.set(entity.id, canvas);
  return canvas;
}

// The tail beats live — its rate is swim speed, its sweep the fish's pace.
// The dead hold theirs still.
function drawTail(ctx: CanvasRenderingContext2D, ind: Individual, frame: Frame, beat: number) {
  const { species, tone } = ind;
  const len = species.length;
  const spread = len * (0.28 + 0.5 * species.flow);
  const sweep =
    frame.speed > 0
      ? Math.sin(beat) * (0.22 + 0.2 * Math.min(1, frame.speed / species.pace))
      : 0.12;
  ctx.save();
  ctx.translate(-len * 0.4, 0);
  ctx.rotate(sweep);
  ctx.fillStyle = rgba(shaded(tone, 0.8), 0.85);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-spread * 0.55, -spread * 0.75, -spread, -spread * 0.5);
  ctx.quadraticCurveTo(-spread * 0.45, 0, -spread, spread * 0.5);
  ctx.quadraticCurveTo(-spread * 0.55, spread * 0.75, 0, 0);
  ctx.fill();
  ctx.restore();
}

// Behind frosted glass: the veil softens whatever it covers.
function drawVeil(ctx: CanvasRenderingContext2D, ind: Individual, frame: Frame) {
  if (frame.veil <= 0) return;
  const len = ind.species.length;
  ctx.fillStyle = 'rgba(150, 178, 192, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 0, len * 0.7, len * ind.species.height * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawFish(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  entity: Entity,
  now: number,
  anim: Transition | null,
) {
  const ind = individualFor(entity);
  const steady = postureFor(entity.status);

  // One integration step per frame, at the steady posture's pace; the dead
  // hold still.
  const s = swimmerFor(entity, ind, steadySpeed(entity, ind, steady), now);
  // The school this fish belongs to, read from the registry placement refreshed
  // this frame. Only a swim posture rides it; the dead leave it for the gravel.
  const home = schoolHome(entity, schoolOf(entity), x, y, w, h, now);
  // The flora a maintenance fish shelters in; only the rest posture takes it.
  const shelter = shelterFor(entity, x, y, w, h);

  let frame = postureFrame(entity, ind, steady, s, x, y, h, now, home, shelter);
  if (anim) {
    // One-shot motion: the scene blends its own postures, once (UI.md).
    const from = postureFrame(entity, ind, postureFor(anim.from), s, x, y, h, now, home, shelter);
    frame = blendFrames(from, frame, easeOutCubic(anim.t));
  }
  // Where the fish is this frame: the hit test names it where it swims.
  drawn.set(entity.id, { x: frame.x, y: frame.y });

  const k = frame.scale / ind.scale;
  const sprite = bodySprite(entity, ind);
  ctx.save();
  ctx.translate(frame.x, frame.y);
  ctx.rotate(frame.roll);
  ctx.scale(frame.facing * k, k);
  ctx.globalAlpha = frame.alpha;
  // Tail first: the body rides on top of its base.
  drawTail(ctx, ind, frame, s.beat);
  ctx.drawImage(
    sprite,
    -sprite.width / (2 * SUPER),
    -sprite.height / (2 * SUPER),
    sprite.width / SUPER,
    sprite.height / SUPER,
  );
  drawVeil(ctx, ind, frame);
  ctx.restore();
}