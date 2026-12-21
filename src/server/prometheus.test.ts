import { describe, expect, it } from 'vitest';
import { queryToEntity, statusOf, valuesOf } from './prometheus';
import type { PrometheusQueryResponse } from './prometheus';

function scalar(value: string): PrometheusQueryResponse {
  return { status: 'success', data: { resultType: 'scalar', value: [0, value] } };
}

function vector(...values: string[]): PrometheusQueryResponse {
  return {
    status: 'success',
    data: { resultType: 'vector', result: values.map((value) => ({ value: [0, value] })) },
  };
}

function failed(): PrometheusQueryResponse {
  return { status: 'error', error: 'query execution failed' };
}

describe('valuesOf', () => {
  it('reads a scalar result', () => {
    expect(valuesOf(scalar('1'))).toEqual([1]);
  });

  it('reads a vector result', () => {
    expect(valuesOf(vector('1', '0'))).toEqual([1, 0]);
  });

  it('reads no values from an error response', () => {
    expect(valuesOf(failed())).toEqual([]);
  });

  it('reads no values from an empty vector', () => {
    expect(valuesOf(vector())).toEqual([]);
  });
});

describe('statusOf', () => {
  it('reads no values as unknown', () => {
    expect(statusOf([])).toBe('unknown');
  });

  it('reads a zero as down', () => {
    expect(statusOf([0])).toBe('down');
  });

  it('reads any zero in a vector as down', () => {
    expect(statusOf([1, 0, 1])).toBe('down');
  });

  it('reads a non-zero as up', () => {
    expect(statusOf([1])).toBe('up');
  });

  it('reads a vector with no zeros as up', () => {
    expect(statusOf([1, 2])).toBe('up');
  });

  it('reads a NaN as unknown rather than up', () => {
    expect(statusOf([Number.NaN])).toBe('unknown');
  });
});

describe('queryToEntity', () => {
  it('derives the id from the source and the query index', () => {
    const entity = queryToEntity('prom', 2, 'up', scalar('1'));
    expect(entity.id).toBe('prom:2');
    expect(entity.source).toBe('prom');
  });

  it('names the light after the query', () => {
    const entity = queryToEntity('prom', 0, 'node_load1', scalar('1'));
    expect(entity.name).toBe('node_load1');
  });

  it('reads the light as a query kind', () => {
    const entity = queryToEntity('prom', 0, 'up', scalar('1'));
    expect(entity.kind).toBe('query');
  });

  it('maps a zero value to down', () => {
    expect(queryToEntity('prom', 0, 'up', scalar('0')).status).toBe('down');
  });

  it('maps a non-zero value to up', () => {
    expect(queryToEntity('prom', 0, 'up', scalar('1')).status).toBe('up');
  });

  it('maps a vector with any zero to down', () => {
    expect(queryToEntity('prom', 0, 'up', vector('1', '0')).status).toBe('down');
  });

  it('maps an error response to unknown', () => {
    expect(queryToEntity('prom', 0, 'up', failed()).status).toBe('unknown');
  });

  it('maps an empty vector to unknown', () => {
    expect(queryToEntity('prom', 0, 'up', vector()).status).toBe('unknown');
  });

  it('carries the first value as the value metric', () => {
    const entity = queryToEntity('prom', 0, 'up', scalar('1'));
    expect(entity.metrics).toEqual({ value: 1 });
  });

  it('omits metrics when there is no value', () => {
    expect(queryToEntity('prom', 0, 'up', failed()).metrics).toBeUndefined();
  });
});