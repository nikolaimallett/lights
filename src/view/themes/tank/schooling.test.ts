import { describe, expect, it } from 'vitest';
import {
  computeSchools,
  schoolDrift,
  schoolHome,
  schoolKey,
  schoolStation,
  BOB,
  SCHOOL_RADIUS,
  TRAVEL,
} from './schooling';
import type { Entity, Probe } from '../../../shared/model';
import type { Placed } from '..';

function fish(id: string, source: string, probe?: Probe, tags?: string[]): Entity {
  return { id, source, name: id, kind: 'host', probe, tags, status: 'up', metrics: {} };
}

function at(entity: Entity, x: number, y: number): Placed {
  return { entity, x, y };
}

describe('schoolKey', () => {
  it('groups one species of a district into one school', () => {
    expect(schoolKey(fish('a', 'ridgeway', 'ping'))).toBe(
      schoolKey(fish('b', 'ridgeway', 'ping')),
    );
  });

  it('separates districts', () => {
    expect(schoolKey(fish('a', 'ridgeway', 'ping'))).not.toBe(
      schoolKey(fish('a', 'pines', 'ping')),
    );
  });

  it('separates species', () => {
    expect(schoolKey(fish('a', 'ridgeway', 'ping'))).not.toBe(
      schoolKey(fish('a', 'ridgeway', 'tcp')),
    );
  });

  it('reads a fish without a probe as the most basic check', () => {
    expect(schoolKey(fish('a', 'ridgeway'))).toBe(schoolKey(fish('a', 'ridgeway', 'ping')));
  });

  it('groups fish that share a leading tag into one school', () => {
    // Same tag, different districts and species — the tag is the relation.
    expect(schoolKey(fish('a', 'ridgeway', 'ping', ['stack=paperless']))).toBe(
      schoolKey(fish('b', 'pines', 'tcp', ['stack=paperless'])),
    );
  });

  it('separates fish with different leading tags', () => {
    expect(schoolKey(fish('a', 'ridgeway', 'ping', ['stack=paperless']))).not.toBe(
      schoolKey(fish('a', 'ridgeway', 'ping', ['stack=immich'])),
    );
  });

  it('reads a tagged fish’s leading tag as its school', () => {
    expect(schoolKey(fish('a', 'ridgeway', 'ping', ['host=harbor']))).toBe('host=harbor');
  });

  it('keeps a tagged fish apart from an untagged one', () => {
    expect(schoolKey(fish('a', 'ridgeway', 'ping', ['host=harbor']))).not.toBe(
      schoolKey(fish('b', 'ridgeway', 'ping')),
    );
  });
});

describe('computeSchools', () => {
  const guppy = () => schoolKey(fish('a', 'r', 'ping'));

  it('centres a school on the mean of its members', () => {
    const school = computeSchools([
      at(fish('a', 'r', 'ping'), 0.2, 0.4),
      at(fish('b', 'r', 'ping'), 0.4, 0.6),
    ]).get(guppy())!;
    expect(school.x).toBeCloseTo(0.3);
    expect(school.y).toBeCloseTo(0.5);
    expect(school.size).toBe(2);
  });

  it('measures the extent of the members', () => {
    const school = computeSchools([
      at(fish('a', 'r', 'ping'), 0.2, 0.4),
      at(fish('b', 'r', 'ping'), 0.4, 0.6),
    ]).get(guppy())!;
    expect(school.halfX).toBeCloseTo(0.1);
    expect(school.halfY).toBeCloseTo(0.1);
  });

  it('keeps the school of a lone fish at the fish itself', () => {
    const school = computeSchools([at(fish('a', 'r', 'ping'), 0.3, 0.5)]).get(guppy())!;
    expect(school.x).toBeCloseTo(0.3);
    expect(school.y).toBeCloseTo(0.5);
    expect(school.halfX).toBe(0);
    expect(school.halfY).toBe(0);
    expect(school.size).toBe(1);
  });

  it('groups districts and species apart', () => {
    const schools = computeSchools([
      at(fish('a', 'r', 'ping'), 0.2, 0.4),
      at(fish('b', 'r', 'tcp'), 0.3, 0.5),
      at(fish('c', 'p', 'ping'), 0.6, 0.5),
    ]);
    expect(schools.size).toBe(3);
  });
});

describe('schoolDrift', () => {
  const school = { x: 0.3, y: 0.5, halfX: 0.1, halfY: 0.1, size: 4 };

  it('holds the school of a lone fish still', () => {
    const lone = { x: 0.3, y: 0.5, halfX: 0, halfY: 0, size: 1 };
    expect(schoolDrift(lone, 'k', 1234)).toEqual({ x: 0, y: 0 });
  });

  it('travels between columns but stays at its depth', () => {
    for (const now of [0, 5000, 20000, 90000]) {
      const d = schoolDrift(school, 'k', now);
      expect(Math.abs(d.x)).toBeLessThanOrEqual(TRAVEL + 1e-9);
      expect(Math.abs(d.y)).toBeLessThanOrEqual(BOB * school.halfY + 1e-9);
    }
  });

  it('is seeded and slow-changing', () => {
    expect(schoolDrift(school, 'k', 4000)).toEqual(schoolDrift(school, 'k', 4000));
    const a = schoolDrift(school, 'k', 10000);
    const b = schoolDrift(school, 'k', 11000);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.05);
  });
});

describe('schoolStation', () => {
  it('is stable per fish and varies across fish', () => {
    const a = schoolStation(fish('a', 'r', 'ping'));
    expect(schoolStation(fish('a', 'r', 'ping'))).toEqual(a);
    const stations = new Set(
      Array.from({ length: 24 }, (_, i) => {
        const s = schoolStation(fish(`f${i}`, 'r', 'ping'));
        return `${s.dx.toFixed(3)},${s.dy.toFixed(3)}`;
      }),
    );
    expect(stations.size).toBeGreaterThan(3);
  });

  it('stays inside the school radius', () => {
    for (let i = 0; i < 50; i++) {
      const s = schoolStation(fish(`f${i}`, 'r', 'ping'));
      expect(Math.hypot(s.dx, s.dy)).toBeLessThanOrEqual(SCHOOL_RADIUS + 1e-9);
    }
  });
});

describe('schoolHome', () => {
  it('does not move a lone fish', () => {
    const school = { x: 0.3, y: 0.5, halfX: 0, halfY: 0, size: 1 };
    const home = schoolHome(fish('a', 'r', 'ping'), school, 300, 500, 1000, 1000, 12345);
    expect(home.x).toBeCloseTo(300);
    expect(home.y).toBeCloseTo(500);
  });

  it('draws a schoolmate toward the school', () => {
    // A school centred to the right of the fish's placed point.
    const school = { x: 0.5, y: 0.5, halfX: 0.1, halfY: 0.1, size: 6 };
    const home = schoolHome(fish('a', 'r', 'ping'), school, 200, 500, 1000, 1000, 12345);
    expect(home.x).toBeGreaterThan(200);
  });

  it('keeps the school inside the tank', () => {
    // A school rooted near the glass still travels, but its center stays in.
    const school = { x: 0.05, y: 0.5, halfX: 0.1, halfY: 0.1, size: 6 };
    for (const now of [0, 15000, 40000, 80000]) {
      const home = schoolHome(fish('a', 'r', 'ping'), school, 50, 500, 1000, 1000, now);
      expect(home.x).toBeGreaterThanOrEqual(0);
      expect(home.x).toBeLessThanOrEqual(1000);
    }
  });

  it('is deterministic', () => {
    const school = { x: 0.5, y: 0.5, halfX: 0.1, halfY: 0.1, size: 6 };
    expect(schoolHome(fish('a', 'r', 'ping'), school, 200, 500, 1000, 1000, 12345)).toEqual(
      schoolHome(fish('a', 'r', 'ping'), school, 200, 500, 1000, 1000, 12345),
    );
  });
});