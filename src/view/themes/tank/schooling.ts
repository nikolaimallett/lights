// Schooling: related fish — same district and species — swim together as a
// loose school rather than each holding its own territory (themes.md). A
// school's home is the centroid of its members' placed points, drifting slowly
// within the district, so both channels still read: placement says which
// district, the species' depth says which band, and the school gathers the
// species within the district. The dead settle apart — they leave the school
// for the gravel.
//
// This is flocking in the lightest form that fits the seam: cohesion to a
// drifting school center plus a seeded per-fish station (the school's personal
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
// The school's center drifts slowly within its members' extent, so the school
// stays in its district.
export const DRIFT_SPAN = 0.35;
const DRIFT_RATE = 0.12;

const SALTS = { drift: 131, station: 133, stationAngle: 134 };

/** A school's identity: the district (source) × the species (probe). */
export function schoolKey(entity: Entity): string {
  return `${entity.source}\u0000${entity.probe ?? 'ping'}`;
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

/** The school's center at a moment: the centroid plus a slow seeded drift
 *  bounded within the members' extent, so the school stays in its district. */
export function schoolDrift(
  school: School,
  key: string,
  now: number,
): { x: number; y: number } {
  if (school.halfX <= 0 && school.halfY <= 0) return { x: 0, y: 0 };
  const t = now / 1000;
  const phaseX = unitHash(key, SALTS.drift) * Math.PI * 2;
  const phaseY = unitHash(key, SALTS.drift + 1) * Math.PI * 2;
  return {
    x: Math.sin(t * DRIFT_RATE + phaseX) * DRIFT_SPAN * school.halfX,
    y: Math.sin(t * DRIFT_RATE * 0.7 + phaseY) * DRIFT_SPAN * school.halfY,
  };
}

/** A fish's seeded station within its school, px. Stable per id, varied across
 *  fish, bounded by the school's radius. */
export function schoolStation(entity: Entity): { dx: number; dy: number } {
  const radius = SCHOOL_RADIUS * (0.35 + 0.65 * unitHash(entity.id, SALTS.station));
  const angle = unitHash(entity.id, SALTS.stationAngle) * Math.PI * 2;
  return { dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius };
}

/** Where a swimming fish homes: between its placed point and its school's
 *  drifting center plus station. A lone fish's school is itself, so a school
 *  of one doesn't move it. */
export function schoolHome(
  entity: Entity,
  school: School | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  now: number,
): { x: number; y: number } {
  if (!school) return { x, y };
  const drift = schoolDrift(school, schoolKey(entity), now);
  const station = school.size >= 2 ? schoolStation(entity) : { dx: 0, dy: 0 };
  const tx = (school.x + drift.x) * w + station.dx;
  const ty = (school.y + drift.y) * h + station.dy;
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