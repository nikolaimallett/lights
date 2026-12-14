// The scene's only source of randomness: an FNV-1a style hash over a string
// and a salt, mapped to [0, 1). Placement, terrain, and coloration all draw
// from it, so a scene is stable across reloads and never repeats a pattern.
export function unitHash(text: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Avalanche. Without it, ids differing in one character land a fixed
  // distance apart — numeric native ids (kuma:1, kuma:2, …) would read as
  // one repeated color.
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}