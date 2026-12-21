import { describe, expect, it } from 'vitest';
import type { Entity } from '../shared/model';
import { formatMetric, panelLines } from './detail';
import { tankTheme } from './themes/tank';
import { valleyTheme } from './themes/valley';
import type { Placed } from './themes';

function light(over: Partial<Entity> = {}): Entity {
  return { id: 'a', source: 'kuma', name: 'web-01', kind: 'service', status: 'up', ...over };
}

describe('panelLines', () => {
  it('reads a light out in full', () => {
    const entity = light({
      probe: 'http',
      tags: ['prod', 'web'],
      metrics: { latencyMs: 42.5, trend: 0.3 },
    });
    expect(panelLines(entity)).toEqual([
      'web-01',
      'up · service · http',
      'source: kuma',
      'tags: prod, web',
      'latency: 42.5 ms',
      'trend: 0.3',
    ]);
  });

  it('says only what a light carries', () => {
    expect(panelLines(light())).toEqual(['web-01', 'up · service', 'source: kuma']);
  });
});

describe('metric units', () => {
  /** The metric lines of a readout, without the name and shape above them. */
  function metricLines(metrics: Record<string, number>): string[] {
    return panelLines(light({ metrics })).slice(3);
  }

  it('speaks a unit suffix plainly', () => {
    expect(metricLines({ latencyMs: 42.5 })).toEqual(['latency: 42.5 ms']);
  });

  it('reads a percent without a space', () => {
    expect(metricLines({ cpuPct: 34, memoryPct: 62, diskPct: 71 })).toEqual([
      'cpu: 34%',
      'memory: 62%',
      'disk: 71%',
    ]);
  });

  it('reads an absolute memory as MB, and a gigabyte as one', () => {
    expect(metricLines({ memoryMb: 116.5 })).toEqual(['memory: 116.5 MB']);
    expect(metricLines({ memoryMb: 16384 })).toEqual(['memory: 16.4 GB']);
  });

  it('leaves a key with no unit bare', () => {
    expect(metricLines({ load: 1.23, value: 3.14, trend: 0.35 })).toEqual([
      'load: 1.23',
      'value: 3.14',
      'trend: 0.35',
    ]);
  });
});

describe('formatMetric', () => {
  it('keeps whole numbers and rounds the rest', () => {
    expect(formatMetric(42)).toBe('42');
    expect(formatMetric(42.123456)).toBe('42.12');
    expect(formatMetric(0.5)).toBe('0.5');
  });

  it('keeps the extremes readable', () => {
    expect(formatMetric(12345.678)).toBe('1.23e+4');
    expect(formatMetric(0.005)).toBe('0.005');
  });
});

describe('hit testing', () => {
  // A light at the middle of a 1000×1000 canvas and one near its right edge.
  const placed: Placed[] = [
    { entity: light({ id: 'near' }), x: 0.5, y: 0.5 },
    { entity: light({ id: 'far' }), x: 0.9, y: 0.5 },
  ];

  it('names the nearest light within reach', () => {
    expect(valleyTheme.hitTest?.(505, 502, placed, 1000, 1000)?.id).toBe('near');
    expect(valleyTheme.hitTest?.(890, 505, placed, 1000, 1000)?.id).toBe('far');
  });

  it('leaves the pointer alone beyond reach', () => {
    expect(valleyTheme.hitTest?.(700, 500, placed, 1000, 1000)).toBeNull();
  });

  it('names a fish at its placed point until it has swum', () => {
    expect(tankTheme.hitTest?.(890, 505, placed, 1000, 1000)?.id).toBe('far');
  });
});