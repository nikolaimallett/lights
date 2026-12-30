// The roads' traffic: the kinds of vehicle a tap's observed traffic reads as.
// The density is the data's — the count of each kind sets how many of its
// vehicles are on the road — and their motion is the scene's medium, the way
// the aquarium's swim is: the road is alive, but what it carries is real (UI.md,
// flows.md: roads and traffic are real data).

import type { Traffic, TrafficKind } from '../../../shared/model';
import { unitHash } from '../../hash';
import { CITY, LANES, VEHICLES } from './theme';

// The order the kinds are read in, so a frame is deterministic regardless of
// the record's key order.
const KINDS: readonly TrafficKind[] = ['tcp', 'udp', 'broadcast'];

// Bake sprites at 2x so the vehicles stay crisp on retina.
const SUPER = 2;
// The salt the vehicles' seeded places on the road draw from.
const PLACE_SALT = 501;
// A kind never packs more than this many vehicles onto the road, however the
// traffic surges — the street reads as busy, not as a car park.
const MAX_PER_KIND = 24;

// Pre-rendered vehicles: one sprite per kind, drawn at each vehicle's place.
// The traffic is a handful of sprites a frame, not a handful of gradients.
const sprites = new Map<TrafficKind, HTMLCanvasElement>();

function carSprite(kind: TrafficKind): HTMLCanvasElement {
  const cached = sprites.get(kind);
  if (cached) return cached;
  const { rgb, length, height } = VEHICLES[kind];
  const [r, g, b] = rgb;
  const size = Math.ceil(length * 2 * SUPER);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  // The glow, so the traffic reads as lights on the road.
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.45)`);
  glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();

  // The body: a small rectangle.
  const wide = length * SUPER;
  const tall = height * SUPER;
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.9)`;
  ctx.fillRect(c - wide / 2, c - tall / 2, wide, tall);

  sprites.set(kind, canvas);
  return canvas;
}

/** How many of a kind's vehicles the observed traffic puts on the road. A kind
 *  with no traffic reads as no vehicles — the street is quiet, not busy for
 *  want of data. */
export function vehiclesFor(kind: TrafficKind, count: number): number {
  if (count <= 0) return 0;
  return Math.min(MAX_PER_KIND, Math.ceil(count / VEHICLES[kind].perVehicle));
}

export function drawTraffic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  traffic: Traffic,
  now: number,
) {
  const roadTop = CITY.ground * h;
  const band = CITY.street * h;
  const t = now / 1000;

  for (const kind of KINDS) {
    const vehicle = VEHICLES[kind];
    const n = vehiclesFor(kind, traffic.counts[kind]);
    if (n === 0) continue;
    const sprite = carSprite(kind);
    const size = sprite.width / SUPER;

    for (let i = 0; i < n; i++) {
      const lane = LANES[i % LANES.length];
      const y = roadTop + lane.at * band;
      // The vehicle's place: a seeded offset across the road, moving at the
      // vehicle's pace in the lane's direction, wrapping at the edges. The
      // offset is the vehicle's own — stable per kind and index — so the road
      // does not shuffle when the traffic changes.
      const offset = unitHash(`${kind}:${i}`, PLACE_SALT) * w;
      const x = ((((offset + lane.dir * vehicle.speed * t) % w) + w) % w);
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
    }
  }
}