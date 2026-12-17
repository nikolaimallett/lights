// Shelter: a maintenance fish rests in or beside the kelp and rocks rather
// than hovering mid-water (themes.md). Intentional downtime reads as
// sheltering: the breath pulse stays; only the posture's address changes.
//
// The flora's seeded spots live here, and the scene draws from them, so a
// resting fish settles where the kelp and rocks actually are — the two never
// drift apart. Everything is seeded, so a shelter is stable across resyncs
// and the kiosk's gentle reloads.

import type { Entity } from '../../../shared/model';
import { unitHash } from '../../hash';
import { FLORA, SUBSTRATE } from './theme';

// The flora's seeds. The scene draws from these spots and a resting fish takes
// shelter among them, so the geometry lives in one place.
const SALTS = {
  rockX: 71,
  rockRx: 72,
  rockRy: 73,
  kelpX: 75,
  kelpHeight: 76,
  kelpSway: 77,
  kelpWidth: 78,
};

export interface RockSpot {
  x: number;
  rx: number;
  ry: number;
}

export interface KelpSpot {
  x: number;
  height: number;
  /** Seeded sway phase, rad — the strand's lean. */
  sway: number;
  /** Strand thickness, px. */
  lineWidth: number;
}

export function rockSpots(w: number): RockSpot[] {
  const spots: RockSpot[] = [];
  for (let i = 0; i < FLORA.rocks; i++) {
    const x = (0.08 + 0.84 * unitHash(`rock:${i}`, SALTS.rockX)) * w;
    const rx = (0.02 + 0.035 * unitHash(`rock:${i}`, SALTS.rockRx)) * w;
    const ry = rx * (0.35 + 0.2 * unitHash(`rock:${i}`, SALTS.rockRy));
    spots.push({ x, rx, ry });
  }
  return spots;
}

export function kelpSpots(w: number, h: number): KelpSpot[] {
  const spots: KelpSpot[] = [];
  for (let i = 0; i < FLORA.kelp; i++) {
    const x = (0.06 + 0.88 * unitHash(`kelp:${i}`, SALTS.kelpX)) * w;
    const height = (0.07 + 0.13 * unitHash(`kelp:${i}`, SALTS.kelpHeight)) * h;
    const sway = unitHash(`kelp:${i}`, SALTS.kelpSway) * Math.PI * 2;
    const lineWidth = 1.6 + 1.6 * unitHash(`kelp:${i}`, SALTS.kelpWidth);
    spots.push({ x, height, sway, lineWidth });
  }
  return spots;
}

// A resting fish's nook: a small seeded offset so it settles beside the flora
// and doesn't stack with its schoolmates at the same spot.
const NOOK = { x: 141, y: 142 };
const NOOK_REACH = 12;

/** Where a maintenance fish shelters: in or beside the nearest kelp or rock,
 *  with a small seeded nook so it doesn't stack with its schoolmates. The
 *  breath pulse stays; only the posture's address changes. */
export function shelterFor(
  entity: Entity,
  x: number,
  y: number,
  w: number,
  h: number,
): { x: number; y: number } {
  const top = SUBSTRATE.top * h;
  // A rest point per flora spot: mid-strand for kelp, mid-rock for rock.
  const rest: { x: number; y: number }[] = [];
  for (const k of kelpSpots(w, h)) rest.push({ x: k.x, y: top - k.height * 0.5 });
  for (const r of rockSpots(w)) rest.push({ x: r.x, y: top - r.ry * 0.3 });
  if (rest.length === 0) return { x, y };

  // The nearest shelter to where the fish would otherwise hover.
  let best = rest[0];
  let bestDist = (best.x - x) ** 2 + (best.y - y) ** 2;
  for (const r of rest) {
    const d = (r.x - x) ** 2 + (r.y - y) ** 2;
    if (d < bestDist) {
      best = r;
      bestDist = d;
    }
  }

  // A seeded nook, so the fish settles beside the flora and doesn't stack.
  const dx = (unitHash(entity.id, NOOK.x) - 0.5) * 2 * NOOK_REACH;
  const dy = (unitHash(entity.id, NOOK.y) - 0.5) * NOOK_REACH;
  return {
    x: Math.min(w, Math.max(0, best.x + dx)),
    y: Math.min(top - 2, Math.max(0, best.y + dy)),
  };
}