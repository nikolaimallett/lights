import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');

// Placeholder estate until the synthetic generator lands.
const snapshot = () => ({
  at: Date.now(),
  entities: [
    { id: 'syn-01', name: 'atlas-01', kind: 'host', status: 'up' },
    { id: 'syn-02', name: 'atlas-02', kind: 'host', status: 'up' },
    { id: 'syn-03', name: 'nyx-01', kind: 'service', status: 'up' },
    { id: 'syn-04', name: 'nyx-02', kind: 'service', status: 'up' },
    { id: 'syn-05', name: 'orin-01', kind: 'endpoint', status: 'up' },
    { id: 'syn-06', name: 'orin-02', kind: 'endpoint', status: 'up' },
    { id: 'syn-07', name: 'vesper-01', kind: 'query', status: 'up' },
    { id: 'syn-08', name: 'vesper-02', kind: 'query', status: 'down' },
  ],
});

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
    res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot())}\n\n`);
    const beat = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => clearInterval(beat));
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

server.listen(PORT, () => {
  console.log(`lights listening on http://localhost:${PORT}`);
});