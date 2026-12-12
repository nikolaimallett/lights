// Thin slice: render the placeholder snapshot as static lights.
// The landscape, procedural placement, and animation land in later phases.

type Status = 'up' | 'down' | 'pending' | 'maintenance' | 'unknown';

interface Snapshot {
  at: number;
  entities: Array<{ id: string; name: string; kind: string; status: Status }>;
}

// Fixed spots until procedural placement lands.
const SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0.16, 0.54],
  [0.25, 0.47],
  [0.34, 0.56],
  [0.43, 0.45],
  [0.53, 0.51],
  [0.62, 0.46],
  [0.72, 0.55],
  [0.85, 0.49],
];

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const ctx = canvas?.getContext('2d');

let snapshot: Snapshot | null = null;

function draw() {
  if (!canvas || !ctx || !snapshot) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  for (const [i, entity] of snapshot.entities.entries()) {
    const [fx, fy] = SPOTS[i % SPOTS.length];
    const x = fx * w;
    const y = fy * h;
    if (entity.status === 'up') {
      lit(ctx, x, y);
    } else {
      dark(ctx, x, y);
    }
  }
}

function lit(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const r = 16;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, 'rgba(255, 187, 102, 0.5)');
  glow.addColorStop(1, 'rgba(255, 187, 102, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffcf99';
  ctx.beginPath();
  ctx.arc(x, y, 2.4, 0, Math.PI * 2);
  ctx.fill();
}

function dark(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = 'rgba(150, 160, 178, 0.25)';
  ctx.beginPath();
  ctx.arc(x, y, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

function fit() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  draw();
}

const stream = new EventSource('/stream');
stream.addEventListener('snapshot', (event) => {
  snapshot = JSON.parse((event as MessageEvent<string>).data) as Snapshot;
  draw();
});

window.addEventListener('resize', fit);
fit();