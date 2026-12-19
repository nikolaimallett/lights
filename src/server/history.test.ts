import { describe, expect, it } from 'vitest';
import { createHistory, trendOf, type Sample } from './history';
import type { Entity } from '../shared/model';

/** A light the buffer records. */
function light(id: string, metrics?: Record<string, number>): Entity {
  return { id, source: 'test', name: id, kind: 'host', status: 'up', metrics };
}

/** One sample per value, a minute apart, carrying a single key. */
function samples(values: number[], key = 'latency'): Sample[] {
  return values.map((value, i) => ({
    at: i * 60_000,
    status: 'up' as const,
    metrics: { [key]: value },
  }));
}

describe('trendOf', () => {
  it('reads a climbing metric as degrading', () => {
    const trend = trendOf(samples([10, 10, 10, 10, 10, 10, 12, 14, 16, 18, 20]), 'latency');
    expect(trend).toBe(-0.6);
  });

  it('reads a falling metric as improving', () => {
    const trend = trendOf(samples([20, 20, 20, 20, 20, 20, 18, 16, 14, 12, 10]), 'latency');
    expect(trend).toBe(0.3);
  });

  it('reads a steady metric as neutral', () => {
    expect(trendOf(samples([10, 10, 10, 10, 10, 10, 10, 10]), 'latency')).toBe(0);
  });

  it('reads no trend until there is a past to compare', () => {
    expect(trendOf(samples([10, 10, 10, 10, 10]), 'latency')).toBeUndefined();
    expect(trendOf(samples([10, 10, 10, 10, 10, 10]), 'latency')).toBe(0);
  });

  it('reads no trend for a metric the samples do not carry', () => {
    expect(trendOf(samples([10, 10, 10, 10, 10, 10, 10, 10]), 'load')).toBeUndefined();
  });

  it('skips readings that are not numbers', () => {
    const noisy: Sample[] = [];
    for (let i = 0; i < 10; i++) {
      noisy.push({
        at: i * 60_000,
        status: 'up',
        metrics: { latency: i === 6 ? Number.NaN : 10 },
      });
    }
    expect(trendOf(noisy, 'latency')).toBe(0);
  });

  it('clamps a verdict to the channel’s range', () => {
    const trend = trendOf(samples([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1000]), 'latency');
    expect(trend).toBe(-1);
  });

  it('reads each key the samples carry on its own', () => {
    const both: Sample[] = samples([10, 10, 10, 10, 10, 10, 12, 14, 16, 18, 20]).map((s) => ({
      ...s,
      metrics: { latency: 5, load: s.metrics!.latency },
    }));
    expect(trendOf(both, 'load')).toBe(-0.6);
    expect(trendOf(both, 'latency')).toBe(0);
  });
});

describe('createHistory', () => {
  it('forgets a light the world no longer holds', () => {
    const history = createHistory({ sampleMs: 1000, windowMs: 60_000 });
    for (let i = 0; i < 8; i++) {
      history.record(light('a', { latency: 10 + i }), i * 1000);
    }
    expect(history.trend('a', 'latency')).toBeLessThan(0);
    history.prune(new Set());
    expect(history.trend('a', 'latency')).toBeUndefined();
  });

  it('lets go of what the window has outlived', () => {
    const history = createHistory({ sampleMs: 1000, windowMs: 5000 });
    history.record(light('a', { latency: 100 }), 0);
    for (let at = 1000; at <= 6000; at += 1000) {
      history.record(light('a', { latency: 10 }), at);
    }
    // The high outlier at the head of the window is gone; what remains is the
    // steady tail, which reads flat rather than warm against the old spike.
    expect(history.trend('a', 'latency')).toBe(0);
  });
});