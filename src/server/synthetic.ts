import type { Entity, Event, Kind, Source, Snapshot, Status } from '../shared/model';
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
}

// Four districts, one per synthetic source, so placement-by-source is
// exercised exactly as it will be with real adapters.
const DISTRICTS: readonly District[] = [
  {
    id: 'ridgeway',
    kind: 'host',
    share: 0.3,
    words: ['atlas', 'nyx', 'orin', 'vesper', 'sol', 'ember', 'kite', 'moth'],
  },
  {
    id: 'old-town',
    kind: 'service',
    share: 0.27,
    words: ['ledger', 'forge', 'relay', 'quarry', 'beacon', 'cellar', 'kiln', 'press'],
  },
  {
    id: 'lakeside',
    kind: 'endpoint',
    share: 0.23,
    words: ['harbor', 'reed', 'drift', 'canal', 'sluice', 'jetty', 'ferry', 'inlet'],
  },
  {
    id: 'pines',
    kind: 'query',
    share: 0.2,
    words: ['pine', 'cedar', 'hollow', 'spruce', 'birch', 'aspen', 'juniper', 'larch'],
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
// transitions a minute across the whole estate, not a flickering wall.
const RATES: Record<Status, Partial<Record<Status, number>>> = {
  up: { down: 0.0004, maintenance: 0.0002 },
  pending: { up: 0.06, down: 0.01 },
  down: { up: 0.02 },
  maintenance: { up: 0.008 },
  unknown: { up: 0.01 },
};

const MIN_LATENCY = 2;
const MAX_LATENCY = 4000;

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

function nextLatency(latency: number, rng: () => number): number {
  let next = latency + latency * (rng() - 0.5) * 0.25;
  if (rng() < 0.003) next *= 2 + rng() * 6; // rare spike
  return Math.min(MAX_LATENCY, Math.max(MIN_LATENCY, next));
}

export interface Estate {
  sources: readonly Source[];
  snapshot(at?: number): Snapshot;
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

  DISTRICTS.forEach((district, index) => {
    sources.push({ id: district.id, type: 'synthetic' });
    for (let i = 0; i < counts[index]; i++) {
      const word = district.words[i % district.words.length];
      const generation = Math.floor(i / district.words.length) + 1;
      const name = `${word}-${String(generation).padStart(2, '0')}`;
      entities.push({
        id: `${district.id}:${name}`,
        source: district.id,
        name,
        kind: district.kind,
        status: bootStatus(rng),
        metrics: { latency: Math.round((4 + rng() * 56) * 10) / 10 },
      });
    }
  });

  return {
    sources,
    snapshot(at = Date.now()) {
      return {
        at,
        entities: entities.map((e) => ({ ...e, metrics: { ...e.metrics } })),
      };
    },
    step(now = Date.now()) {
      const prev = entities;
      entities = prev.map((entity) => {
        const metrics = { ...entity.metrics };
        metrics.latency = nextLatency(metrics.latency ?? 10, rng);
        return { ...entity, status: nextStatus(entity.status, rng), metrics };
      });
      return diff(prev, entities, now);
    },
  };
}