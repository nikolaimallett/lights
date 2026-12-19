// A short ring buffer per entity (design.md §Storage): the last state and
// metrics, so a light's trend is a fact of its own history rather than a
// guess. It is in memory, not SQLite — the buffer is short, the estate is
// small, and nothing outlives the process, so a database would be ceremony.

import type { Entity, Status } from '../shared/model';

/** One reading of an entity: the status it held and the metrics it carried. */
export interface Sample {
  at: number;
  status: Status;
  metrics?: Record<string, number>;
}

export interface HistoryOptions {
  /** How far back the buffer reaches. Default 48h. */
  windowMs?: number;
  /** How often an entity is sampled. Default 60s. */
  sampleMs?: number;
}

export interface History {
  /** Sample an entity's state and metrics — at most once per sample
   *  interval, so a world that ticks every two seconds does not write the
   *  same reading thirty times over. */
  record(entity: Entity, at: number): void;
  /** The trend one metric key tells: the recent readings against the
   *  baseline they came from, in [-1, 1]. Positive when the recent readings
   *  sit below the baseline. Undefined until there is a past to compare a
   *  present against. */
  trend(entityId: string, key: string): number | undefined;
  /** Forget entities the world no longer holds, so a monitor that is deleted
   *  does not leave its history behind. */
  prune(present: ReadonlySet<string>): void;
}

// The buffer reaches two days back and samples every minute: long enough for
// a slow story to read against its own past, short enough that the whole
// estate's history stays small in memory.
const WINDOW_MS = 48 * 60 * 60 * 1000;
const SAMPLE_MS = 60 * 1000;

// A trend needs a past and a present: the last few samples are the recent
// readings, and everything before them is the baseline they are read against.
// Until there are more samples than the recent window holds, there is no
// story to tell.
const RECENT_SAMPLES = 5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The trend one metric key's readings tell. A reading below its baseline is
 *  a light on the upswing, so the deviation reads positive when the recent
 *  mean sits under the older mean; the floor keeps a small baseline from
 *  magnifying noise into a verdict. Pure, so it is testable against samples
 *  without a buffer. */
export function trendOf(samples: readonly Sample[], key: string): number | undefined {
  const values: number[] = [];
  for (const sample of samples) {
    const value = sample.metrics?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
  }
  if (values.length <= RECENT_SAMPLES) return undefined;
  const recent = values.slice(-RECENT_SAMPLES);
  const older = values.slice(0, -RECENT_SAMPLES);
  const mean = (xs: readonly number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const baseline = mean(older);
  const now = mean(recent);
  const deviation = (baseline - now) / Math.max(Math.abs(baseline), 1);
  return clamp(Math.round(deviation * 100) / 100, -1, 1);
}

export function createHistory(options: HistoryOptions = {}): History {
  const windowMs = options.windowMs ?? WINDOW_MS;
  const sampleMs = options.sampleMs ?? SAMPLE_MS;
  const buffers = new Map<string, Sample[]>();
  const lastSampled = new Map<string, number>();

  return {
    record(entity, at) {
      const last = lastSampled.get(entity.id);
      if (last !== undefined && at - last < sampleMs) return;
      lastSampled.set(entity.id, at);
      let buffer = buffers.get(entity.id);
      if (buffer === undefined) {
        buffer = [];
        buffers.set(entity.id, buffer);
      }
      buffer.push({
        at,
        status: entity.status,
        metrics: entity.metrics ? { ...entity.metrics } : undefined,
      });
      // What the window has let go leaves the buffer; the oldest readings are
      // the first to go.
      const cutoff = at - windowMs;
      let drop = 0;
      while (drop < buffer.length && buffer[drop].at < cutoff) drop++;
      if (drop > 0) buffer.splice(0, drop);
    },
    trend(entityId, key) {
      return trendOf(buffers.get(entityId) ?? [], key);
    },
    prune(present) {
      for (const id of buffers.keys()) {
        if (!present.has(id)) {
          buffers.delete(id);
          lastSampled.delete(id);
        }
      }
    },
  };
}