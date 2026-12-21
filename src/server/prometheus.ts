// Prometheus adapter (design.md §Ingestion): one configured PromQL query
// becomes one light. lights queries Prometheus directly over its HTTP API —
// the stable, standard surface — so this is plain node fetch, no protocol
// client. The source's `interval` sets the poll schedule; between polls the
// last set stands (stale lights beat none).

import type { Entity, Source, Status } from '../shared/model';
import type { Adapter } from './ingest';

// The slice of a /api/v1/query response lights reads. Prometheus's API is
// stable, but the result can be a vector, a scalar, or a string; lights only
// reads the numeric values, and everything else reads as unknown.
export interface PrometheusSample {
  value: [number, string];
}

export interface PrometheusQueryResponse {
  status: string;
  data?: {
    resultType?: string;
    result?: PrometheusSample[];
    value?: [number, string];
  };
  error?: string;
}

// When a source sets no interval, poll every thirty seconds — calm for both
// sides, and the value lights.example.toml shows.
const DEFAULT_INTERVAL = 30000;

/** Collect the numeric values a query response carries. An error, a string
 *  result, or an empty vector all carry none. */
export function valuesOf(response: PrometheusQueryResponse): number[] {
  if (response.status !== 'success' || !response.data) return [];
  const data = response.data;
  if (data.resultType === 'scalar' && data.value) return [Number(data.value[1])];
  if (data.resultType === 'vector' && data.result) {
    return data.result.map((sample) => Number(sample.value[1]));
  }
  return [];
}

/** Derive a status from the query's values: a zero is down, anything
 *  reported that isn't is up, and nothing reported is unknown. A NaN (a
 *  degenerate result) reads as unknown rather than up. */
export function statusOf(values: number[]): Status {
  if (values.length === 0) return 'unknown';
  if (values.some((value) => value === 0)) return 'down';
  if (values.some((value) => Number.isNaN(value))) return 'unknown';
  return 'up';
}

/** Map one query's response to an entity. Pure, so it is testable against
 *  fixtures without a server. The query's first value rides along as the
 *  `value` metric. */
export function queryToEntity(
  sourceId: string,
  index: number,
  query: string,
  response: PrometheusQueryResponse,
): Entity {
  const values = valuesOf(response);
  return {
    id: `${sourceId}:${index}`,
    source: sourceId,
    name: query,
    kind: 'query',
    status: statusOf(values),
    metrics: values.length > 0 ? { value: values[0] } : undefined,
  };
}

/** Run one PromQL query against the source's /api/v1/query. Rejects on a
 *  network error or a body that isn't JSON; resolves with the parsed response
 *  otherwise — an error response is a resolved result, not a rejection. */
export async function runQuery(url: string, query: string): Promise<PrometheusQueryResponse> {
  const base = url.replace(/\/+$/, '');
  const endpoint = `${base}/api/v1/query?query=${encodeURIComponent(query)}`;
  const response = await fetch(endpoint);
  return (await response.json()) as PrometheusQueryResponse;
}

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** The url a prometheus source polls, said plainly when it isn't set. */
function requireUrl(source: Source): string {
  if (!source.url) {
    throw new Error(`prometheus source "${source.id}" needs a url`);
  }
  return source.url;
}

/** The Prometheus adapter: a pull adapter that runs the configured queries on
 *  its own schedule and maps each query to one light. A query that can't reach
 *  the server keeps its last light; the world never sees a throw. */
export function prometheusAdapter(source: Source): Adapter {
  const url = requireUrl(source);
  const queries = source.queries ?? [];
  const interval = source.interval ?? DEFAULT_INTERVAL;

  let entities: Entity[] = [];
  let lastPollAt = 0;
  let inFlight = false;

  async function poll(): Promise<void> {
    const results = await Promise.allSettled(queries.map((query) => runQuery(url, query)));
    const next: Entity[] = [];
    for (let i = 0; i < queries.length; i++) {
      const result = results[i];
      if (result.status === 'fulfilled') {
        next[i] = queryToEntity(source.id, i, queries[i], result.value);
      } else {
        // Stale lights beat none: keep the last light, or read as unknown.
        next[i] = entities[i] ?? queryToEntity(source.id, i, queries[i], { status: 'error' });
        console.error(`lights: prometheus "${source.id}" query "${queries[i]}" failed: ${reasonOf(result.reason)}`);
      }
    }
    entities = next;
  }

  return {
    refresh() {
      const now = Date.now();
      if (inFlight || now - lastPollAt < interval) return;
      lastPollAt = now;
      inFlight = true;
      void poll().finally(() => {
        inFlight = false;
      });
    },
    current() {
      return entities;
    },
  };
}