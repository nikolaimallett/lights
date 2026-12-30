// The skyline: a night city seen from across the water. Windows carry the
// estate — brightness carries status, hue carries trend — and the roads below
// carry the traffic a tap observed. Palette tweaks adjust the constants here;
// the scene and its motion ride with the theme (UI.md).

import type { Status, TrafficKind } from '../../../shared/model';
import type { Season } from '../../environment';

export interface Look {
  rgb: [number, number, number];
  coreAlpha: number;
  haloAlpha: number;
  /** Window width, CSS px. */
  wide: number;
  /** Window height, CSS px. */
  tall: number;
  /** Halo radius, CSS px. */
  glow: number;
}

// Brightness carries status (UI.md): a lit window is warm; one that goes dark
// leaves a cool ember so its place stays findable. The windows are small and
// rectangular — the estate read as a city, not a valley of round lamps.
export const LOOKS: Record<Status, Look> = {
  up: { rgb: [255, 199, 132], coreAlpha: 1.0, haloAlpha: 0.5, wide: 2.6, tall: 3.4, glow: 6 },
  pending: { rgb: [255, 199, 132], coreAlpha: 0.5, haloAlpha: 0.15, wide: 2.2, tall: 3.0, glow: 4.5 },
  maintenance: { rgb: [255, 207, 152], coreAlpha: 0.85, haloAlpha: 0.3, wide: 2.4, tall: 3.2, glow: 5 },
  // Lit but unwell: on and warm-ish, yet a shade off and its glow pulled in.
  degraded: { rgb: [240, 202, 130], coreAlpha: 0.7, haloAlpha: 0.24, wide: 2.4, tall: 3.2, glow: 5 },
  down: { rgb: [150, 168, 200], coreAlpha: 0.9, haloAlpha: 0.2, wide: 2.2, tall: 3.0, glow: 4 },
  unknown: { rgb: [180, 176, 162], coreAlpha: 0.32, haloAlpha: 0.05, wide: 2.0, tall: 2.6, glow: 3.2 },
};

// The selected window is marked, not changed: a faint ring in the readout's
// ink (detail.ts) — status and trend keep reading.
export const SELECTION = { rgb: [238, 233, 222] as [number, number, number], alpha: 0.4 };

// Warm color-temperature anchors for the lit statuses, the valley's cozy rule
// read as city windows: each window picks one deterministically from its id,
// so the estate has texture instead of one bulb repeated. All anchors stay
// warm.
export const WARM_TONES: readonly (readonly [number, number, number])[] = [
  [255, 158, 72], // deep sodium amber
  [255, 182, 100], // amber
  [255, 201, 132], // warm amber — the scene's anchor
  [255, 218, 162], // warm yellow
  [255, 232, 192], // pale warm white
];

// The sky through the day, the city's own keyframes. Every anchor stays dark
// enough that the windows and embers stay findable at any hour: the city is a
// dark place, so even its day is a muted overcast, not a noon (the valley's
// rule, read across town).
export interface SkyStop {
  hour: number;
  top: readonly [number, number, number];
  horizon: readonly [number, number, number];
}

export const SKY_KEYS: readonly SkyStop[] = [
  { hour: 0, top: [3, 5, 11], horizon: [10, 15, 28] }, // midnight
  { hour: 4.5, top: [5, 8, 16], horizon: [18, 17, 30] }, // before dawn
  { hour: 6.5, top: [15, 19, 32], horizon: [52, 38, 44] }, // dawn
  { hour: 9, top: [22, 28, 40], horizon: [44, 52, 62] }, // morning
  { hour: 12, top: [26, 33, 44], horizon: [50, 58, 70] }, // noon, overcast
  { hour: 15, top: [23, 30, 41], horizon: [46, 54, 64] }, // afternoon
  { hour: 18, top: [12, 15, 25], horizon: [48, 34, 42] }, // dusk
  { hour: 20.5, top: [6, 9, 16], horizon: [15, 21, 34] }, // night falls
];

// The season's tint on the sky — a small, named bias that composes with the
// hour's sky (the valley's rule).
export const SEASON_TINT: Record<Season, readonly [number, number, number]> = {
  winter: [-5, -2, 10],
  spring: [-2, 5, 4],
  summer: [10, 5, -4],
  autumn: [8, 2, -7],
};

// The city's masses and its street. Buildings rise from the ground line; the
// street is the dark band below it, where the traffic runs.
export const CITY = {
  /** The ground line, a fraction of canvas height — buildings rise from here. */
  ground: 0.86,
  /** The street band below the ground, a fraction of canvas height. */
  street: 0.055,
  silhouette: '#05070d',
  /** A second, slightly lighter mass for depth behind the near row. */
  far: '#0a0e18',
  streetColor: '#04060b',
  lane: '#1a2230',
};

// The traffic a tap observes, read as kinds of vehicle on the street. Each
// observed traffic type is a kind of traffic: TCP is the steady commute, UDP
// the quick datagram runners, broadcast the one heavy that sweeps the road.
// The count of each is the data's; their motion is the scene's medium.
export interface Vehicle {
  name: string;
  /** Speed across the street, px/s. */
  speed: number;
  /** Body length, CSS px. */
  length: number;
  /** Body height, CSS px. */
  height: number;
  rgb: readonly [number, number, number];
  /** How many observed flows one vehicle stands for. */
  perVehicle: number;
}

export const VEHICLES: Record<TrafficKind, Vehicle> = {
  tcp: {
    name: 'commuter',
    speed: 34,
    length: 5,
    height: 2.2,
    rgb: [255, 196, 120],
    perVehicle: 2,
  },
  udp: {
    name: 'runner',
    speed: 62,
    length: 3.4,
    height: 1.8,
    rgb: [168, 214, 236],
    perVehicle: 1,
  },
  broadcast: {
    name: 'sweeper',
    speed: 18,
    length: 8,
    height: 3,
    rgb: [236, 150, 128],
    perVehicle: 3,
  },
};

// The two lanes of the street: the fraction of the street band each lane sits
// at, and the direction each runs. Traffic reads as a two-way road.
export const LANES = [
  { at: 0.32, dir: 1 },
  { at: 0.68, dir: -1 },
] as const;