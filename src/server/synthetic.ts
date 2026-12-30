import type {
  Entity,
  Event,
  Kind,
  Probe,
  Source,
  Snapshot,
  Status,
  Traffic,
  TrafficKind,
} from '../shared/model';
import type { Adapter } from './ingest';
import { diff } from './world';

/** A small deterministic PRNG (mulberry32) so estates are reproducible by seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface District {
  id: string;
  kind: Kind;
  share: number;
  words: string[];
  /** How this district's entities are monitored — the aquarium's species
   *  channel. Mixes are district-biased so every probe appears somewhere and
   *  placement-by-source and species are both exercised. */
  probeMix: ReadonlyArray<readonly [Probe, number]>;
}

// Four districts, one per synthetic source, so placement-by-source is
// exercised exactly as it will be with real adapters.
const DISTRICTS: readonly District[] = [
  {
    id: 'ridgeway',
    kind: 'host',
    share: 0.3,
    words: ['atlas', 'nyx', 'orin', 'vesper', 'sol', 'ember', 'kite', 'moth'],
    probeMix: [
      ['ping', 0.7],
      ['tcp', 0.2],
      ['http', 0.1],
    ],
  },
  {
    id: 'old-town',
    kind: 'service',
    share: 0.27,
    words: ['ledger', 'forge', 'relay', 'quarry', 'beacon', 'cellar', 'kiln', 'press'],
    probeMix: [
      ['tcp', 0.6],
      ['http', 0.3],
      ['ping', 0.1],
    ],
  },
  {
    id: 'lakeside',
    kind: 'endpoint',
    share: 0.23,
    words: ['harbor', 'reed', 'drift', 'canal', 'sluice', 'jetty', 'ferry', 'inlet'],
    probeMix: [
      ['http', 0.7],
      ['dns', 0.2],
      ['tcp', 0.1],
    ],
  },
  {
    id: 'pines',
    kind: 'query',
    share: 0.2,
    words: ['pine', 'cedar', 'hollow', 'spruce', 'birch', 'aspen', 'juniper', 'larch'],
    probeMix: [
      ['dns', 0.5],
      ['ping', 0.25],
      ['http', 0.25],
    ],
  },
];

// Boot-time status mix: mostly up, a few still starting, a little
// maintenance, the occasional casualty.
const BOOT: readonly (readonly [Status, number])[] = [
  ['up', 0.84],
  ['pending', 0.08],
  ['maintenance', 0.05],
  ['down', 0.03],
];

// Per-tick transition probabilities, tuned for a calm scene: a handful of
// transitions a minute across the whole estate, not a flickering wall. The
// synthetic estate never degrades — a running-but-failing light is Beszel's
// unhealthy container — so its rates are empty and the walk is untouched.
const RATES: Record<Status, Partial<Record<Status, number>>> = {
  up: { down: 0.0004, maintenance: 0.0002 },
  pending: { up: 0.06, down: 0.01 },
  down: { up: 0.02 },
  maintenance: { up: 0.008 },
  degraded: {},
  unknown: { up: 0.01 },
};

const MIN_LATENCY = 2;
const MAX_LATENCY = 4000;

// How fast the latency baseline follows the walk. A slow baseline is what
// makes "degrading" and "improving" mean something.
const BASELINE_ALPHA = 0.05;

// The traffic the estate's tap observes: a baseline count per kind, the way a
// quiet estate reads. The counts breathe around these — busier and quieter,
// with the occasional surge — drawn from the estate's own seed, so the roads
// are as reproducible as the lights (design.md §Network tap).
const TRAFFIC_BASE: readonly (readonly [TrafficKind, number])[] = [
  ['broadcast', 5],
  ['tcp', 26],
  ['udp', 13],
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// One step of the traffic walk: drift around the baseline with a gentle pull
// back, so the roads breathe rather than wander, plus a rare surge. Counts are
// whole and never negative — a road with negative traffic is not a thing.
function nextTraffic(count: number, base: number, rng: () => number): number {
  let next = count + (base - count) * 0.12 + (rng() - 0.5) * Math.max(3, base * 0.35);
  if (rng() < 0.006) next *= 1.5 + rng() * 2;
  return Math.max(0, Math.round(next));
}

function bootStatus(rng: () => number): Status {
  const roll = rng();
  let cumulative = 0;
  for (const [status, share] of BOOT) {
    cumulative += share;
    if (roll < cumulative) return status;
  }
  return 'up';
}

function nextStatus(status: Status, rng: () => number): Status {
  const roll = rng();
  let cumulative = 0;
  for (const [to, probability] of Object.entries(RATES[status]) as Array<[Status, number]>) {
    cumulative += probability;
    if (roll < cumulative) return to;
  }
  return status;
}

function pickProbe(mix: ReadonlyArray<readonly [Probe, number]>, rng: () => number): Probe {
  const roll = rng();
  let cumulative = 0;
  for (const [probe, weight] of mix) {
    cumulative += weight;
    if (roll < cumulative) return probe;
  }
  return mix[mix.length - 1][0];
}

function nextLatency(latency: number, rng: () => number): number {
  let next = latency + latency * (rng() - 0.5) * 0.25;
  if (rng() < 0.003) next *= 2 + rng() * 6; // rare spike
  return Math.min(MAX_LATENCY, Math.max(MIN_LATENCY, next));
}

export interface Estate {
  sources: readonly Source[];
  snapshot(at?: number): Snapshot;
  /** The traffic the estate's tap has observed — the roads' reading. */
  traffic(): Traffic;
  /** Advance one tick; returns the transitions that fired. */
  step(now?: number): Event[];
}

export interface EstateOptions {
  seed?: number;
  /** Total lights, distributed across districts. Default 200. */
  size?: number;
}

export function createSyntheticEstate(options: EstateOptions = {}): Estate {
  const seed = options.seed ?? 0;
  const size = options.size ?? 200;
  const rng = mulberry32(seed);

  const counts = DISTRICTS.map((district) => Math.floor(size * district.share));
  const remainder = size - counts.reduce((sum, count) => sum + count, 0);
  counts[counts.indexOf(Math.max(...counts))] += remainder;

  const sources: Source[] = [];
  let entities: Entity[] = [];
  const baselines = new Map<string, number>();
  // The traffic walk starts at the baselines and breathes from there.
  let trafficCounts = Object.fromEntries(TRAFFIC_BASE) as Record<TrafficKind, number>;

  DISTRICTS.forEach((district, index) => {
    sources.push({ id: district.id, type: 'synthetic' });
    for (let i = 0; i < counts[index]; i++) {
      const word = district.words[i % district.words.length];
      const generation = Math.floor(i / district.words.length) + 1;
      const name = `${word}-${String(generation).padStart(2, '0')}`;
      const id = `${district.id}:${name}`;
      const status = bootStatus(rng);
      const latencyMs = Math.round((4 + rng() * 56) * 10) / 10;
      entities.push({
        id,
        source: district.id,
        name,
        kind: district.kind,
        probe: pickProbe(district.probeMix, rng),
        status,
        metrics: { latencyMs, trend: 0 },
      });
      baselines.set(id, latencyMs);
    }
  });

  return {
    sources,
    snapshot(at = Date.now()) {
      return {
        at,
        entities: entities.map((e) => ({ ...e, metrics: { ...e.metrics } })),
        traffic: { counts: { ...trafficCounts } },
      };
    },
    traffic() {
      return { counts: { ...trafficCounts } };
    },
    step(now = Date.now()) {
      const prev = entities;
      entities = prev.map((entity) => {
        const metrics = { ...entity.metrics };
        metrics.latencyMs = nextLatency(metrics.latencyMs ?? 10, rng);
        // The hue channel's signal: latency drifting above or below the slow
        // baseline. Improving reads warm, degrading reads cold.
        const baseline = baselines.get(entity.id) ?? metrics.latencyMs;
        baselines.set(entity.id, baseline + (metrics.latencyMs - baseline) * BASELINE_ALPHA);
        metrics.trend =
          Math.round(clamp((baseline - metrics.latencyMs) / Math.max(baseline, 1), -1, 1) * 100) /
          100;
        return { ...entity, status: nextStatus(entity.status, rng), metrics };
      });
      // The traffic walk steps after the lights, drawn from the same seed —
      // the roads breathe as the estate lives.
      const nextTrafficCounts = { ...trafficCounts };
      for (const [kind, base] of TRAFFIC_BASE) {
        nextTrafficCounts[kind] = nextTraffic(trafficCounts[kind], base, rng);
      }
      trafficCounts = nextTrafficCounts;
      return diff(prev, entities, now);
    },
  };
}

/** The synthetic estate as an adapter: refresh() advances the generator's
 *  walk, and the world diffs what the estate used to diff for itself. The
 *  estate also observes traffic, so the adapter carries it to the world. */
export function syntheticAdapter(estate: Estate): Adapter {
  return {
    refresh() {
      estate.step();
    },
    current() {
      return estate.snapshot().entities;
    },
    traffic() {
      return estate.traffic();
    },
  };
}