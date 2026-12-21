// The quiet readout (flows.md 0.3.0): hover names the light under the pointer,
// a click reads it out — source, kind, probe, tags, status, and the metrics it
// carries. Theme-agnostic and drawn on the canvas: the landscape stays the
// entire UI (UI.md), so the detail is small and faint, and it retreats when
// not in use. Kiosk mode asks for none of it.

import type { Entity } from '../shared/model';

// Warm off-white — the readout borrows the estate's own palette, never a
// dashboard's.
const ink = (alpha: number) => `rgba(238, 233, 222, ${alpha})`;
const BACKING = 'rgba(4, 6, 10, 0.72)';
const FONT = 'system-ui, sans-serif';
const LINE_PX = 12;
const LINE_H = 15;
const PAD = 9;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A metric as the readout says it: whole numbers as they are, the rest
 *  rounded to two decimals, and the extremes kept readable rather than
 *  stretched into a wall of digits. */
export function formatMetric(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 10_000 || abs < 0.01)) {
    const s = value.toPrecision(3);
    return s.includes('e') ? s : s.replace(/\.?0+$/, '');
  }
  return String(Math.round(value * 100) / 100);
}

// The estate's own convention: a metric key may carry its unit as a suffix —
// latencyMs, cpuPct, memoryMb — and the readout says it plainly instead. A
// key with no suffix prints as it is, so a unit lights cannot know (a PromQL
// value) stays bare rather than guessed.
const UNITS: Record<string, string> = { Ms: 'ms', Pct: '%', Mb: 'MB' };

/** One metric line: the key with its unit spoken plainly — "latency: 42.5
 *  ms", "cpu: 34%" — and a memory past a gigabyte reads as one. */
function metricLine(key: string, value: number): string {
  for (const [suffix, unit] of Object.entries(UNITS)) {
    if (!key.endsWith(suffix)) continue;
    const name = key.slice(0, -suffix.length);
    if (unit === 'MB' && value >= 1000) {
      const gb = Math.round((value / 1000) * 10) / 10;
      return `${name}: ${gb} GB`;
    }
    return `${name}: ${formatMetric(value)}${unit === '%' ? '' : ' '}${unit}`;
  }
  return `${key}: ${formatMetric(value)}`;
}

/** What a pinned light says: its name, its status and shape, its source, its
 *  tags, and every metric it carries. Pure, so the readout is testable. */
export function panelLines(entity: Entity): string[] {
  const lines = [entity.name];
  const shape: string[] = [entity.status, entity.kind];
  if (entity.probe) shape.push(entity.probe);
  lines.push(shape.join(' · '));
  lines.push(`source: ${entity.source}`);
  if (entity.tags?.length) lines.push(`tags: ${entity.tags.join(', ')}`);
  for (const [key, value] of Object.entries(entity.metrics ?? {})) {
    lines.push(metricLine(key, value));
  }
  return lines;
}

/** The hover label: the light's name and status, held beside the pointer and
 *  gone when the pointer leaves. */
export function drawHover(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const text = `${entity.name} — ${entity.status}`;
  ctx.save();
  ctx.font = `${LINE_PX}px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  const tw = ctx.measureText(text).width;
  // Beside the pointer, flipped to the other side near the edge so the label
  // never leaves the canvas.
  let tx = x + 12;
  if (tx + tw + 6 > w) tx = x - 12 - tw - 6;
  tx = clamp(tx, 6, Math.max(6, w - tw - 6));
  let ty = y + 20;
  if (ty + 6 > h) ty = y - 12;
  ty = clamp(ty, LINE_PX + 6, Math.max(LINE_PX + 6, h - 6));
  ctx.fillStyle = BACKING;
  ctx.fillRect(tx - 5, ty - LINE_PX - 6, tw + 10, LINE_PX + 12);
  ctx.fillStyle = ink(0.9);
  ctx.fillText(text, tx, ty);
  ctx.restore();
}

/** The pinned readout: what the light is and the metrics it carries, held
 *  beside the click that pinned it. */
export function drawPanel(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const lines = panelLines(entity);
  ctx.save();
  ctx.font = `${LINE_PX}px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  let tw = 0;
  for (const line of lines) tw = Math.max(tw, ctx.measureText(line).width);
  const boxW = tw + PAD * 2;
  const boxH = (lines.length - 1) * LINE_H + LINE_PX + 8;
  // Beside the click that pinned it, flipped and clamped so the panel stays
  // on the canvas.
  let bx = x + 14;
  if (bx + boxW > w - 6) bx = x - 14 - boxW;
  bx = clamp(bx, 6, Math.max(6, w - boxW - 6));
  let by = y + 12;
  if (by + boxH > h - 6) by = y - 12 - boxH;
  by = clamp(by, 6, Math.max(6, h - boxH - 6));
  ctx.fillStyle = BACKING;
  ctx.fillRect(bx, by, boxW, boxH);
  lines.forEach((line, i) => {
    // The name leads, the status and shape follow, the rest recedes.
    ctx.fillStyle = ink(i === 0 ? 0.95 : i === 1 ? 0.8 : 0.65);
    ctx.fillText(line, bx + PAD, by + LINE_PX + 2 + i * LINE_H);
  });
  ctx.restore();
}