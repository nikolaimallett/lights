import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Event } from '../shared/model';
import { createSyntheticEstate } from './synthetic';

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');
const TICK_MS = 2_000;
const HEARTBEAT_MS = 25_000;
// Re-sending the snapshot keeps the slow trend channel current on a wall
// display that never reconnects.
const SNAPSHOT_MS = 30_000;

const seed = process.env.LIGHTS_SEED
  ? Number(process.env.LIGHTS_SEED)
  : Math.floor(Math.random() * 0x7fff_ffff);
const size = Number(process.env.LIGHTS_SIZE ?? 200);
const estate = createSyntheticEstate({ seed, size });

const clients = new Set<ServerResponse>();

function snapshotFrame() {
  return `event: snapshot\ndata: ${JSON.stringify(estate.snapshot())}\n\n`;
}

function broadcast(event: Event) {
  const frame = `event: transition\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of clients) client.write(frame);
}

function broadcastSnapshot() {
  const frame = snapshotFrame();
  for (const client of clients) client.write(frame);
}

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

  if (path === '/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(snapshotFrame());
    clients.add(res);
    const beat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    req.on('close', () => {
      clearInterval(beat);
      clients.delete(res);
    });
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
  for (const event of estate.step()) {
    console.log(`${event.entityId} ${event.from} -> ${event.to}`);
    broadcast(event);
  }
}, TICK_MS);

setInterval(broadcastSnapshot, SNAPSHOT_MS);

server.listen(PORT, () => {
  console.log(`lights listening on http://localhost:${PORT} (seed ${seed}, ${size} lights)`);
});