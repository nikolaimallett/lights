// Beszel adapter (design.md §Ingestion): one system becomes one light.
// Beszel is a PocketBase app, so lights reads it over plain HTTP — the
// systems registry for identity and status, the latest system_stats records
// for metrics. The credential is a PocketBase user token, sent as the raw
// Authorization header; it is issued out-of-band from the account's email
// and password, and lights says plainly when the hub refuses it.

import type { Entity, Source, Status } from '../shared/model';
import type { Adapter } from './ingest';

// The slice of a Beszel system record lights reads. Beszel's API can drift
// between minor releases (design.md §Ingestion), so these are deliberately
// partial — re-check them against a live instance on upgrade.
export interface BeszelSystem {
  id: string;
  name: string;
  /** The hub's own reading of the agent: up, down, paused, or pending. */
  status: string;
}

// The slice of a Beszel container record lights reads. `status` is Docker's
// own, human-readable ("Up 6 days", "Exited (1) …"); `health` is the
// healthcheck reading: 0 none, 1 starting, 2 healthy, 3 unhealthy. The cpu and
// memory ride along as metrics — a container's memory is an absolute
// (memoryMb), while a system's memory is a percentage (memoryPct).
export interface BeszelContainer {
  id: string;
  name: string;
  status: string;
  health: number;
  /** The id of the system this container runs on. */
  system: string;
  cpu: number;
  memory: number;
}

// The slice of a system_stats record lights reads — Beszel's ultra-compact
// stats keys, and only the flat numbers a light can carry. Bandwidth and the
// rest stay in the hub.
export interface BeszelStats {
  /** CPU usage, percent. */
  cpu?: number;
  /** Memory usage, percent (Beszel's "mp"). */
  mp?: number;
  /** Root disk usage, percent (Beszel's "dp"). */
  dp?: number;
  /** Load average [1m, 5m, 15m]; lights reads the first. */
  la?: number[];
}

interface BeszelStatRecord {
  system: string;
  stats?: BeszelStats;
}

interface PocketBasePage {
  totalPages?: number;
  items?: unknown[];
}

// Beszel's statuses read straight onto lights': a paused system is the hub
// being told to stand down, which Kuma reads the same way as a paused
// monitor.
const STATUS_BY_BESZEL: Record<string, Status> = {
  up: 'up',
  down: 'down',
  paused: 'maintenance',
  pending: 'pending',
};

// When a source sets no interval, poll every thirty seconds — the same calm
// the Prometheus adapter keeps.
const DEFAULT_INTERVAL = 30000;

// The hub writes one stats record per system per minute; ten minutes of
// headroom covers an agent that misses a beat, and paging past one page
// makes the window safe for any estate size.
const STATS_WINDOW_MS = 10 * 60 * 1000;

// PocketBase's ceiling for a records page.
const PER_PAGE = 500;

/** The flat numbers a stats record carries, as lights metrics. A record
 *  with none of them reads as no metrics rather than empty ones. */
export function statsToMetrics(stats?: BeszelStats): Record<string, number> | undefined {
  if (!stats) return undefined;
  const metrics: Record<string, number> = {};
  if (typeof stats.cpu === 'number') metrics.cpuPct = stats.cpu;
  if (typeof stats.mp === 'number') metrics.memoryPct = stats.mp;
  if (typeof stats.dp === 'number') metrics.diskPct = stats.dp;
  if (Array.isArray(stats.la) && typeof stats.la[0] === 'number') metrics.load = stats.la[0];
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

/** Map one Beszel system — and its latest stats, if any — to an entity.
 *  Pure, so it is testable against fixtures without a hub. A system is a
 *  host, and it carries no probe: Beszel reads every system the same way,
 *  through its agent, so a scene wanting a species falls back to the most
 *  basic check. */
export function systemToEntity(
  sourceId: string,
  system: BeszelSystem,
  stats?: BeszelStats,
): Entity {
  return {
    id: `${sourceId}:${system.id}`,
    source: sourceId,
    name: system.name,
    kind: 'host',
    status: STATUS_BY_BESZEL[system.status] ?? 'unknown',
    metrics: statsToMetrics(stats),
  };
}

// The compose stack is the name prefix before the first dash or underscore —
// a best effort, not a field Beszel exposes. Multi-word projects mis-split
// (paperless-ngx reads as "paperless"), and that is accepted; a name with no
// separator carries no stack.
export function stackOf(name: string): string | undefined {
  const match = name.match(/^([A-Za-z0-9]+)[_-]/);
  return match ? match[1] : undefined;
}

// A container's healthcheck reading: Beszel answers 3 when the check fails.
const HEALTH_UNHEALTHY = 3;

/** Map a container's Docker status and healthcheck to a lights status. A
 *  running container whose healthcheck fails reads as degraded — lit but unwell
 *  — rather than up; everything else reads off the lifecycle word. */
export function containerStatus(container: BeszelContainer): Status {
  const status = container.status.toLowerCase();
  if (status.startsWith('up')) {
    return container.health === HEALTH_UNHEALTHY ? 'degraded' : 'up';
  }
  if (status.startsWith('exited') || status.startsWith('dead')) return 'down';
  if (status.startsWith('created')) return 'pending';
  if (status.startsWith('paused')) return 'maintenance';
  return 'unknown';
}

/** Map one Beszel container — and its host's name, when the systems list can
 *  resolve it — to an entity. A container is a service. Its tags carry the
 *  relations a school reads: the stack it belongs to (best effort) and the host
 *  it runs on, the stack leading so the finer relation groups the school. */
export function containerToEntity(
  sourceId: string,
  container: BeszelContainer,
  hostName?: string,
): Entity {
  const tags: string[] = [];
  const stack = stackOf(container.name);
  if (stack) tags.push(`stack=${stack}`);
  if (hostName) tags.push(`host=${hostName}`);
  const metrics: Record<string, number> = {};
  if (typeof container.cpu === 'number') metrics.cpuPct = container.cpu;
  if (typeof container.memory === 'number') metrics.memoryMb = container.memory;
  return {
    id: `${sourceId}:${container.id}`,
    source: sourceId,
    name: container.name,
    kind: 'service',
    tags: tags.length > 0 ? tags : undefined,
    status: containerStatus(container),
    metrics: Object.keys(metrics).length > 0 ? metrics : undefined,
  };
}

/** The url a beszel source polls, said plainly when it isn't set. */
function requireUrl(source: Source): string {
  if (!source.url) {
    throw new Error(`beszel source "${source.id}" needs a url`);
  }
  return source.url;
}

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** Read a JSON body from the hub, said plainly when the hub refuses. A source
 *  with no credential reads the hub anonymously (design.md §Credentials). */
async function getJson(
  baseUrl: string,
  path: string,
  token: string | undefined,
): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token !== undefined) headers.Authorization = token;
  const response = await fetch(`${baseUrl}${path}`, { headers });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} on ${path}`);
  }
  return response.json();
}

/** Read every page of a PocketBase records list — an estate larger than one
 *  page is read whole, not truncated. */
async function listAll(
  baseUrl: string,
  collection: string,
  query: string,
  token: string | undefined,
): Promise<unknown[]> {
  const items: unknown[] = [];
  for (let page = 1; ; page++) {
    const joiner = query === '' ? '' : '&';
    const path = `/api/collections/${collection}/records?page=${page}&perPage=${PER_PAGE}${joiner}${query}`;
    const body = (await getJson(baseUrl, path, token)) as PocketBasePage;
    const pageItems = body.items ?? [];
    items.push(...pageItems);
    if (pageItems.length === 0 || page >= (body.totalPages ?? 1)) break;
  }
  return items;
}

/** Whether the hub counts the token: PocketBase's auth-refresh answers 200
 *  for a token it accepts and 401 for one it refuses. A source with no
 *  credential has nothing to ask about, and an unreachable hub reads as not
 *  accepted. */
async function tokenAccepted(baseUrl: string, token: string | undefined): Promise<boolean> {
  if (token === undefined) return false;
  try {
    const response = await fetch(`${baseUrl}/api/collections/users/auth-refresh`, {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json' },
      body: '{}',
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** The latest stats record per system: the hub writes them newest first, so
 *  the first record seen for a system is its latest. */
async function latestStats(
  baseUrl: string,
  token: string | undefined,
): Promise<Map<string, BeszelStats>> {
  const cutoff = new Date(Date.now() - STATS_WINDOW_MS)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);
  const filter = `type='1m' && created>='${cutoff}'`;
  const query = `filter=${encodeURIComponent(filter)}&sort=-created`;
  const records = (await listAll(baseUrl, 'system_stats', query, token)) as BeszelStatRecord[];
  const latest = new Map<string, BeszelStats>();
  for (const record of records) {
    if (typeof record.system === 'string' && !latest.has(record.system)) {
      latest.set(record.system, record.stats ?? {});
    }
  }
  return latest;
}

/** The Beszel adapter: a pull adapter that reads the systems registry and the
 *  latest stats on its own schedule. The token is optional — a hub with open
 *  API rules serves the collections to anyone, and lights reads it without a
 *  credential rather than be forced to hold a fake one (design.md
 *  §Credentials). A poll that can't reach the hub keeps the last set; the
 *  world never sees a throw. */
export function beszelAdapter(source: Source, token?: string): Adapter {
  const url = requireUrl(source);
  const base = url.replace(/\/+$/, '');
  const interval = source.interval ?? DEFAULT_INTERVAL;

  let entities: Entity[] = [];
  let lastPollAt = 0;
  let inFlight = false;

  async function poll(): Promise<void> {
    let systems: BeszelSystem[];
    try {
      systems = (await listAll(base, 'systems', '', token)) as BeszelSystem[];
    } catch (error) {
      // Stale lights beat none: keep the last set and say why.
      console.error(`lights: beszel "${source.id}" cannot read the systems list: ${reasonOf(error)}`);
      return;
    }
    if (systems.length === 0 && !(await tokenAccepted(base, token))) {
      // PocketBase reads a list rule as a filter, so a refused token lists an
      // empty page under 200 — an empty list is not proof of an empty estate.
      console.error(
        `lights: beszel "${source.id}" lists no systems and cannot confirm the token — ` +
          `the estate may be empty, or the credential may be refused`,
      );
      return;
    }
    let stats = new Map<string, BeszelStats>();
    try {
      stats = await latestStats(base, token);
    } catch (error) {
      console.error(
        `lights: beszel "${source.id}" cannot read system stats: ${reasonOf(error)} — lights carry status only`,
      );
    }
    // Containers read alongside the systems. A hub that cannot answer the
    // containers list still lights its hosts, so this failure is logged and
    // carried, not fatal.
    let containers: BeszelContainer[] = [];
    try {
      containers = (await listAll(base, 'containers', '', token)) as BeszelContainer[];
    } catch (error) {
      console.error(
        `lights: beszel "${source.id}" cannot read the containers list: ${reasonOf(error)} — lights carry the hosts only`,
      );
    }
    const hostNames = new Map(systems.map((system) => [system.id, system.name]));
    entities = [
      ...systems.map((system) => systemToEntity(source.id, system, stats.get(system.id))),
      ...containers.map((container) =>
        containerToEntity(source.id, container, hostNames.get(container.system)),
      ),
    ];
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