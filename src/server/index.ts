import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Event, Source } from '../shared/model';
import { loadSources, resolveCredential } from './config';
import { createAuth, readAuthConfig, type Auth, type AuthConfig } from './auth';
import { createWorld, type Adapter, type World } from './ingest';
import { beszelAdapter } from './beszel';
import { kumaAdapter } from './kuma';
import { prometheusAdapter } from './prometheus';
import { createSyntheticEstate, syntheticAdapter } from './synthetic';

// Read an environment variable as a number. Unset or empty falls back; a
// value that is not the kind of number asked for stops the server plainly
// rather than limping on with NaN.
function envNumber(
  name: string,
  fallback: number,
  valid: (n: number) => boolean,
  what: string,
): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!valid(n)) {
    console.error(`lights: ${name} must be ${what}, got "${raw}"`);
    process.exit(1);
  }
  return n;
}

const PORT = envNumber(
  'PORT',
  3000,
  (n) => Number.isInteger(n) && n >= 1 && n <= 65_535,
  'a whole number between 1 and 65535',
);
const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');
const TICK_MS = 2_000;
const HEARTBEAT_MS = 25_000;
// Re-sending the snapshot keeps the slow trend channel current on a wall
// display that never reconnects.
const SNAPSHOT_MS = 30_000;

const seed = envNumber(
  'LIGHTS_SEED',
  Math.floor(Math.random() * 0x7fff_ffff),
  (n) => Number.isFinite(n),
  'a number',
);
const size = envNumber(
  'LIGHTS_SIZE',
  200,
  (n) => Number.isInteger(n) && n >= 1,
  'a whole number of lights (1 or more)',
);

// What lights the scene: the config file when one exists, the synthetic
// estate otherwise. LIGHTS_CONFIG points the server elsewhere if needed
// (design.md §Configuration).
const requested = process.env.LIGHTS_CONFIG?.trim() ?? '';
const CONFIG_PATH =
  requested === '' ? join(import.meta.dirname, '..', '..', 'lights.toml') : requested;

// The world is built before the client set and the broadcast helpers exist,
// and those helpers read the world — so the first-sighting nudge goes through
// this holder, which buildWorld wires and the bottom of the file fills in.
let resync: () => void = () => {};

/** Every real source type has an adapter (flows.md 0.3.0); an unknown one
 *  says plainly rather than pretend the source is lit. */
function buildAdapter(source: Source): Adapter {
  if (source.type === 'uptime-kuma') {
    if (!source.url) {
      throw new Error(`source "${source.id}" is uptime-kuma but has no url`);
    }
    if (!source.credentials) {
      throw new Error(
        `source "${source.id}" is uptime-kuma but has no credentials — ` +
          `add credentials = "..." and export the token it names`,
      );
    }
    return kumaAdapter(source, resolveCredential(source.credentials));
  }
  if (source.type === 'prometheus') {
    if (!source.url) {
      throw new Error(`source "${source.id}" is prometheus but has no url`);
    }
    return prometheusAdapter(source);
  }
  if (source.type === 'beszel') {
    if (!source.url) {
      throw new Error(`source "${source.id}" is beszel but has no url`);
    }
    // A beszel source with no credentials reads its hub anonymously — a hub
    // with open API rules serves the collections to anyone (design.md
    // §Credentials). Only a reference that is declared must resolve.
    return beszelAdapter(
      source,
      source.credentials ? resolveCredential(source.credentials) : undefined,
    );
  }
  throw new Error(`no adapter for source type "${source.type}" yet`);
}

function buildWorld(): { world: World; scene: string } {
  if (requested !== '' && !existsSync(CONFIG_PATH)) {
    throw new Error(`LIGHTS_CONFIG points at ${CONFIG_PATH}, which is not there`);
  }
  if (!existsSync(CONFIG_PATH)) {
    const estate = createSyntheticEstate({ seed, size });
    return {
      world: createWorld([syntheticAdapter(estate)], { onFirstSighting: () => resync() }),
      scene: `seed ${seed}, ${size} lights`,
    };
  }
  const sources = loadSources(CONFIG_PATH);
  return {
    world: createWorld(sources.map(buildAdapter), { onFirstSighting: () => resync() }),
    scene: `${sources.length} sources from ${CONFIG_PATH}`,
  };
}

// A misconfigured estate stops the server plainly rather than limping on —
// the same habit as envNumber above.
function mustBuildWorld(): { world: World; scene: string } {
  try {
    return buildWorld();
  } catch (error) {
    console.error(`lights: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

const { world, scene } = mustBuildWorld();

// Auth is opt-in: LIGHTS_OIDC_ISSUER turns it on (design.md §Auth). Unset,
// lights stays LAN-only with no auth, as it always has been. A half-set or
// unread provider stops the server plainly, the same habit as above.
let authConfig: AuthConfig | null;
try {
  authConfig = readAuthConfig(process.env, PORT);
} catch (error) {
  console.error(`lights: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

/** A provider lights cannot read at startup stops it plainly, the same
 *  habit as a missing credential. */
async function mustCreateAuth(config: AuthConfig): Promise<Auth> {
  try {
    return await createAuth(config);
  } catch (error) {
    console.error(`lights: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

const auth: Auth | null = authConfig === null ? null : await mustCreateAuth(authConfig);

const clients = new Set<ServerResponse>();

function snapshotFrame() {
  return `event: snapshot\ndata: ${JSON.stringify(world.snapshot())}\n\n`;
}

function broadcast(event: Event) {
  const frame = `event: transition\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of clients) {
    // A client that vanished between disconnect and cleanup must not be
    // written to: the write can raise an error nobody listens for, and the
    // process goes down with it.
    if (!client.destroyed) client.write(frame);
  }
}

function broadcastSnapshot() {
  const frame = snapshotFrame();
  for (const client of clients) {
    if (!client.destroyed) client.write(frame);
  }
}

resync = broadcastSnapshot;
// Take the estate's first reading before the first client can ask, so a
// snapshot on connect carries what the world already holds. The first-sighting
// nudge is already wired, so a source that arrives later resyncs the wall.
world.tick();

const ASSETS: Record<string, { file: string; type: string }> = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/view.js': { file: 'view.js', type: 'text/javascript; charset=utf-8' },
  '/view.js.map': { file: 'view.js.map', type: 'application/json; charset=utf-8' },
};

const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain' }).end('method not allowed');
    return;
  }

  if (auth !== null) {
    // The dance and its exit stay open; everything else answers a session
    // (design.md §Auth).
    if (await auth.handle(req, res, path)) return;
    if (!auth.admit(req, res)) return;
  }

  if (path === '/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    if (req.method !== 'GET') {
      // HEAD gets the headers and nothing else — no client, no heartbeat.
      res.end();
      return;
    }
    res.write(snapshotFrame());
    clients.add(res);
    const beat = setInterval(() => {
      if (!res.destroyed) res.write(': ping\n\n');
    }, HEARTBEAT_MS);
    const drop = () => {
      clearInterval(beat);
      clients.delete(res);
    };
    req.on('close', drop);
    // A write into a half-dead socket raises an error on the response;
    // without a listener the process dies with it. Clean up instead.
    res.on('error', drop);
    return;
  }

  const asset = ASSETS[path];
  if (!asset) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
    return;
  }

  try {
    const body = await readFile(join(PUBLIC_DIR, asset.file));
    res.writeHead(200, { 'Content-Type': asset.type }).end(body);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end('internal error');
  }
});

setInterval(() => {
  for (const event of world.tick()) {
    console.log(`${event.entityId} ${event.from} -> ${event.to}`);
    broadcast(event);
  }
}, TICK_MS);

setInterval(broadcastSnapshot, SNAPSHOT_MS);

server.listen(PORT, () => {
  console.log(`lights listening on http://localhost:${PORT} (${scene})`);
  if (auth === null) {
    console.log('lights: no SSO configured — LAN-only, no auth (design.md §Auth)');
  }
});
