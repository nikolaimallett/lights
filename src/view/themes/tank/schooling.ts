// Schooling: related fish swim together as a loose school rather than each
// holding its own territory (themes.md). Related means a shared tag when an
// entity carries one (flows.md 0.3.0), else one district and species. A
// school's home is the centroid of its members' placed points; the school
// travels the tank between columns on a slow seeded path while staying at its
// species' depth. The estate still reads: placement says which district the
// school is rooted in, the species' depth says which band it swims in, and the
// school gathers and roams. The dead settle apart — they leave the school for
// the gravel.
//
// This is flocking in the lightest form that fits the seam: cohesion to a
// traveling school center plus a seeded per-fish station (the school's personal
// space). A full boids — alignment among neighbors — would ask the render loop
// for pairwise forces it doesn't hand a theme, and the tank reads as a school
// without it. Everything here is seeded, so a school is stable across resyncs
// and the kiosk's gentle reloads.

import type { Entity } from '../../../shared/model';
import { unitHash } from '../../hash';
import type { Placed } from '..';

// A fish's station within its school, px — personal space, so a school reads
// as a loose aggregate, not a single point.
export const SCHOOL_RADIUS = 34;
// How strongly the school gathers: 0 holds a fish at its placed point, 1 moves
// it wholly to the school. The wish is "rather than each holding its own
// territory," so this leans high and leaves a hint of the individual.
export const COHESION = 0.85;
// The school travels the tank between columns on a slow seeded path — how far
// it ranges from its home district, as a fraction of the tank width.
export const TRAVEL = 0.26;
const TRAVEL_RATE = 0.1;
// The school stays at its species' depth: a gentle vertical bob, bounded by the
// members' extent.
export const BOB = 0.35;
// The school's center is kept this far from the glass.
const TANK_MARGIN = 0.09;

const SALTS = { travel: 135, travelSlow: 136, bob: 137, station: 133, stationAngle: 134 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A school's identity: the entity's leading tag when it carries one — a
 *  shared tag means "related" (flows.md 0.3.0) — else the district (source) ×
 *  the species (probe). */
export function schoolKey(entity: Entity): string {
  const tag = entity.tags?.[0];
  return tag ?? `${entity.source}\u0000${entity.probe ?? 'ping'}`;
}

/** Where a school sits: the centroid of its members' placed points and their
 *  extent, as fractions of the canvas. */
export interface School {
  x: number;
  y: number;
  halfX: number;
  halfY: number;
  size: number;
}

/** The schools of a placed set. Pure: the centroid and extent depend only on
 *  placement, so a school is stable across resyncs and reloads. */
export function computeSchools(placed: Placed[]): Map<string, School> {
  const members = new Map<string, Placed[]>();
  for (const p of placed) {
    const key = schoolKey(p.entity);
    const group = members.get(key);
    if (group) group.push(p);
    else members.set(key, [p]);
  }

  const schools = new Map<string, School>();
  for (const [key, group] of members) {
    let sumX = 0;
    let sumY = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of group) {
      sumX += p.x;
      sumY += p.y;
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    schools.set(key, {
      x: sumX / group.length,
      y: sumY / group.length,
      halfX: (maxX - minX) / 2,
      halfY: (maxY - minY) / 2,
      size: group.length,
    });
  }
  return schools;
}

/** The school's center at a moment, relative to its home district. The school
 *  travels the tank between columns on a slow two-rate seeded path, while a
 *  gentle bob keeps it at its species' depth. A school of one holds still. */
export function schoolDrift(
  school: School,
  key: string,
  now: number,
): { x: number; y: number } {
  if (school.size < 2) return { x: 0, y: 0 };
  const t = now / 1000;
  const fast = unitHash(key, SALTS.travel) * Math.PI * 2;
  const slow = unitHash(key, SALTS.travelSlow) * Math.PI * 2;
  const depth = unitHash(key, SALTS.bob) * Math.PI * 2;
  // Two incommensurate rates, so the path wanders rather than ticking.
  const travel =
    (Math.sin(t * TRAVEL_RATE + fast) + 0.5 * Math.sin(t * TRAVEL_RATE * 0.53 + slow)) / 1.5;
  const bob = Math.sin(t * TRAVEL_RATE * 0.7 + depth) * BOB * school.halfY;
  return { x: travel * TRAVEL, y: bob };
}

/** A fish's seeded station within its school, px. Stable per id, varied across
 *  fish, bounded by the school's radius. */
export function schoolStation(entity: Entity): { dx: number; dy: number } {
  const radius = SCHOOL_RADIUS * (0.35 + 0.65 * unitHash(entity.id, SALTS.station));
  const angle = unitHash(entity.id, SALTS.stationAngle) * Math.PI * 2;
  return { dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius };
}

/** Where a swimming fish homes: between its placed point and its school's
 *  traveling center plus station. The center is kept inside the tank; a school
 *  of one is the fish itself and holds its placed point. */
export function schoolHome(
  entity: Entity,
  school: School | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  now: number,
): { x: number; y: number } {
  if (!school || school.size < 2) return { x, y };
  const drift = schoolDrift(school, schoolKey(entity), now);
  const station = schoolStation(entity);
  const cx = clamp(school.x + drift.x, TANK_MARGIN, 1 - TANK_MARGIN);
  const cy = school.y + drift.y;
  const tx = cx * w + station.dx;
  const ty = cy * h + station.dy;
  return {
    x: x + (tx - x) * COHESION,
    y: y + (ty - y) * COHESION,
  };
}

// The schools of the frame being drawn. Placement refreshes this each frame,
// just before the view draws entities; motion reads it.
let schools = new Map<string, School>();

export function updateSchools(placed: Placed[]): void {
  schools = computeSchools(placed);
}

export function schoolOf(entity: Entity): School | undefined {
  return schools.get(schoolKey(entity));
}