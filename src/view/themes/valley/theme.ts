// A theme is a full landscape: terrain, palette, lighting (UI.md). This is the
// valley — a night valley seen from a ridge. Palette tweaks adjust the
// constants here; the terrain and lighting ride with the theme.

import type { Status } from '../../../shared/model';
import type { Season } from '../../environment';

export interface Look {
  rgb: [number, number, number];
  coreAlpha: number;
  haloAlpha: number;
  /** Core radius, CSS px. */
  dot: number;
  /** Halo radius, CSS px. */
  glow: number;
}

// Brightness carries status (UI.md): warm means lit; a light that goes out
// leaves a cool ember so its place stays findable.
export const LOOKS: Record<Status, Look> = {
  up: { rgb: [255, 197, 128], coreAlpha: 1.0, haloAlpha: 0.5, dot: 1.7, glow: 7 },
  pending: { rgb: [255, 197, 128], coreAlpha: 0.55, haloAlpha: 0.16, dot: 1.3, glow: 5 },
  maintenance: { rgb: [255, 205, 150], coreAlpha: 0.85, haloAlpha: 0.3, dot: 1.4, glow: 5.5 },
  // Lit but unwell: on and warm-ish, yet a shade off and its glow pulled in —
  // the valley's reading of a light that runs but fails.
  degraded: { rgb: [242, 204, 132], coreAlpha: 0.7, haloAlpha: 0.24, dot: 1.5, glow: 5.5 },
  down: { rgb: [158, 176, 208], coreAlpha: 0.9, haloAlpha: 0.2, dot: 1.5, glow: 4.5 },
  unknown: { rgb: [185, 180, 165], coreAlpha: 0.35, haloAlpha: 0.05, dot: 1.1, glow: 3.5 },
};

// The selected light is marked, not changed: a faint ring outside the halo,
// in the readout's own ink (detail.ts) — status and trend keep reading.
export const SELECTION = { rgb: [238, 233, 222] as [number, number, number], alpha: 0.4 };

// Warm color-temperature anchors for the lit statuses. Real towns don't run on
// one sodium bulb — lights vary from deep amber to pale warm white. Each light
// picks one deterministically (by its id), so the estate has texture instead of
// a monochrome. All anchors stay warm: the coziness rule still holds.
export const WARM_TONES: readonly (readonly [number, number, number])[] = [
  [255, 152, 64], // deep sodium amber
  [255, 178, 96], // amber
  [255, 199, 128], // warm amber — the scene's anchor
  [255, 216, 160], // warm yellow
  [255, 230, 190], // pale warm white
];

// The sky through the day — the sky follows the clock (UI.md). Keyframes the
// hour interpolates between, top and horizon as [r, g, b]. Every anchor stays
// dark enough that the estate's lights and embers stay findable at any hour:
// the valley is a dark place, so even its day is a muted overcast, not a noon.
export interface SkyStop {
  hour: number;
  top: readonly [number, number, number];
  horizon: readonly [number, number, number];
}

export const SKY_KEYS: readonly SkyStop[] = [
  { hour: 0, top: [4, 6, 12], horizon: [12, 18, 32] }, // midnight
  { hour: 4.5, top: [6, 9, 18], horizon: [22, 20, 34] }, // before dawn
  { hour: 6.5, top: [18, 22, 36], horizon: [64, 46, 52] }, // dawn
  { hour: 9, top: [26, 33, 45], horizon: [52, 60, 70] }, // morning
  { hour: 12, top: [30, 38, 50], horizon: [58, 68, 80] }, // noon, overcast
  { hour: 15, top: [27, 34, 46], horizon: [54, 62, 72] }, // afternoon
  { hour: 18, top: [14, 17, 28], horizon: [56, 40, 48] }, // dusk
  { hour: 20.5, top: [7, 10, 18], horizon: [18, 24, 38] }, // night falls
];

// The season's tint on the sky — the season follows the calendar (UI.md). A
// small, named bias: winter reads colder, summer a shade
// warmer. It lays over the hour's sky, so the two shifts compose.
export const SEASON_TINT: Record<Season, readonly [number, number, number]> = {
  winter: [-5, -2, 10],
  spring: [-2, 5, 4],
  summer: [10, 5, -4],
  autumn: [8, 2, -7],
};

export const RIDGES = {
  far: '#0a0f1c',
  near: '#030509',
};

// The valley band where lights live (fractions of canvas height).
export const VALLEY = { top: 0.5, bottom: 0.7 };

export interface Ridge {
  base: number;
  /** [amplitude, frequency, phase] sine terms; amplitude is a fraction of h. */
  waves: ReadonlyArray<readonly [number, number, number]>;
}

// Seeded ridgelines: smooth, deterministic hills — never a straight line,
// never a grid.
export const TERRAIN: { far: Ridge; near: Ridge } = {
  far: {
    base: 0.46,
    waves: [
      [0.05, 1.3, 0.7],
      [0.03, 2.9, 2.1],
      [0.015, 5.3, 4.2],
    ],
  },
  near: {
    base: 0.8,
    waves: [
      [0.05, 1.1, 1.9],
      [0.025, 2.3, 3.7],
      [0.012, 4.7, 0.4],
    ],
  },
};