// The aquarium scene: water, gravel, and the fish that carry the estate.
// Species answer to the monitor type (probe); coloration is the individual's
// and means nothing; swim speed is the trend channel. Palette tweaks adjust
// the constants here; the scene and its motion ride with the theme.

import type { Probe } from '../../../shared/model';

/** A species' preferred depth band in the water column: center and half-width,
 *  fractions of the column — 0 at the surface end, 1 at the gravel end. */
export interface Depth {
  center: number;
  spread: number;
}

export interface Species {
  /** The monitor type this species answers to. */
  probe: Probe;
  name: string;
  /** Body length in CSS px. */
  length: number;
  /** Body height as a fraction of length. */
  height: number;
  /** How much tail and fin the species carries (0..1). */
  flow: number;
  /** Typical swim speed, px/s — the "usual" that trend bends. */
  pace: number;
  /** Where the species sits in the water column. */
  depth: Depth;
  /** Coloration anchors an individual draws from, picked by id. */
  tones: readonly (readonly [number, number, number])[];
  /** How the tone breaks up across the body. */
  pattern: 'speckle' | 'bars' | 'marble';
}

// One species per monitor type: a basic ping is a guppy, an http check a
// betta, a tcp check a cichlid, a dns check an angelfish. Silhouettes stay
// distinct at a glance; coloration within a species is the fish's own. Depth
// gradients the column — angelfish ride high, cichlids low (themes.md).
export const SPECIES: Record<Probe, Species> = {
  ping: {
    probe: 'ping',
    name: 'guppy',
    length: 10,
    height: 0.38,
    flow: 0.45,
    pace: 44,
    depth: { center: 0.58, spread: 0.14 }, // mid-water
    tones: [
      [110, 208, 190], // sea green
      [128, 196, 236], // pale blue
      [236, 196, 128], // soft gold
      [168, 214, 160], // moss
    ],
    pattern: 'speckle',
  },
  http: {
    probe: 'http',
    name: 'betta',
    length: 15,
    height: 0.52,
    flow: 1,
    pace: 20,
    depth: { center: 0.4, spread: 0.13 },
    tones: [
      [226, 122, 108], // coral
      [212, 96, 122], // rose
      [96, 178, 196], // teal
      [236, 168, 120], // amber
    ],
    pattern: 'marble',
  },
  tcp: {
    probe: 'tcp',
    name: 'cichlid',
    length: 13,
    height: 0.56,
    flow: 0.6,
    pace: 27,
    depth: { center: 0.72, spread: 0.13 },
    tones: [
      [196, 176, 108], // gold olive
      [128, 186, 176], // teal
      [214, 148, 96], // copper
      [148, 172, 204], // steel
    ],
    pattern: 'bars',
  },
  dns: {
    probe: 'dns',
    name: 'angelfish',
    length: 12,
    height: 0.86,
    flow: 0.55,
    pace: 15,
    depth: { center: 0.26, spread: 0.13 }, // higher in the column
    tones: [
      [208, 214, 220], // silver
      [176, 196, 208], // pale blue-grey
      [224, 204, 176], // warm silver
      [150, 176, 190], // slate
    ],
    pattern: 'bars',
  },
};

// Swim speed is the trend channel (UI.md): degrading pulls a fish below its
// species' typical pace, improving lifts it a little. A living fish never
// stops and never teleports.
export const SPEED = {
  /** How strongly trend [-1, 1] bends the species' typical pace. */
  trendGain: 0.9,
  floor: 0.35,
  ceiling: 1.5,
};

// The water column where fish live (fractions of canvas height).
export const WATER_COLUMN = { top: 0.14, bottom: 0.84 };

export const WATER = {
  surface: '#0e3648',
  mid: '#071c2b',
  deep: '#030a12',
};

// The gravel bed. Dead fish settle here, belly-up — the ember rule's tank
// equivalent: conspicuously findable, never confused with a dim `up`.
export const SUBSTRATE = {
  top: 0.9,
  base: '#0b1620',
  deep: '#050b11',
  gravel: ['#1c2a36', '#243440', '#151f29', '#2c3e4a'] as const,
};

// Light and flora: seeded, never a grid.
export const FLORA = {
  rocks: 5,
  kelp: 7,
  foreground: 3,
  rock: '#101b26',
  kelpColor: '#0e2f2a',
  silhouette: '#020609',
};

// Surface light drifting through the water — the tank's sky, and texture in
// the shimmer's sense: it carries no state.
export const CAUSTICS = {
  count: 4,
  rgb: [150, 214, 222] as const,
  alpha: 0.05,
};

// The selected fish is marked, not changed: a faint ring in the readout's ink
// (detail.ts) that follows the swim — coloration and posture keep reading.
export const SELECTION = { rgb: [238, 233, 222] as [number, number, number], alpha: 0.45 };