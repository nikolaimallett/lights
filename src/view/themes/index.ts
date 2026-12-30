// A theme is a full landscape: terrain, lighting, placement, motion (UI.md) —
// not a palette swap. Scenes register here; the view resolves one from
// ?theme= and otherwise never knows which it is drawing. The server stays
// theme-agnostic. Per-theme roadmaps — what each scene wants next — live in
// themes.md.

import type { Entity, Status, Traffic } from '../../shared/model';
import { skylineTheme } from './skyline';
import { tankTheme } from './tank';
import { valleyTheme } from './valley';

/** Where an entity lives in the scene, as fractions of the canvas. */
export interface Placed {
  entity: Entity;
  x: number;
  y: number;
}

/** An in-flight transition — the only thing allowed to animate (UI.md). */
export interface Transition {
  from: Status;
  to: Status;
  /** Progress through the one-shot blend, 0..1. */
  t: number;
}

export interface Theme {
  id: string;
  /** Everything behind entities — sky and far ridge, water and terrain. */
  drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void;
  /** Everything in front of entities — the near ridge, kelp at the glass. */
  drawForeground(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void;
  /** The estate's traffic — the roads' cars — when the scene has roads and the
   *  world carries traffic. Only real data moves them: the density is read
   *  from the observed traffic, never invented. Optional: a scene without
   *  roads simply isn't asked. */
  drawTraffic?(ctx: CanvasRenderingContext2D, w: number, h: number, traffic: Traffic, now: number): void;
  /** Place entities procedurally; the rule is tied to the scene, not a grid. */
  place(entities: Entity[]): Placed[];
  /** Draw one entity at its placed point (px), with its in-flight
   *  transition, if any. */
  drawEntity(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    entity: Entity,
    now: number,
    anim: Transition | null,
    w: number,
    h: number,
  ): void;
  /** Which entity, if any, sits under this canvas point (px), or null. The
   *  scene answers in its own medium — a light holds its placed point, a
   *  swimming fish holds where it swims — so the view asks rather than
   *  computes. Optional: a scene that does not answer is simply not asked. */
  hitTest?(
    x: number,
    y: number,
    placed: readonly Placed[],
    w: number,
    h: number,
  ): Entity | null;
  /** Marks the selected light in the scene's own medium — the valley rings
   *  its halo, the tank rings the fish as it swims. Optional: a scene that
   *  does not mark simply isn't marked. */
  drawSelection?(ctx: CanvasRenderingContext2D, x: number, y: number, entity: Entity): void;
}

const REGISTRY: Record<string, Theme> = {
  valley: valleyTheme,
  tank: tankTheme,
  skyline: skylineTheme,
};

/** ?theme= picks the scene; an unknown value falls back quietly. */
export function resolveTheme(params: URLSearchParams): Theme {
  const id = params.get('theme');
  // A plain-object registry answers to inherited keys too: without the guard,
  // ?theme=__proto__ resolves to Object.prototype — truthy, but not a theme —
  // and the render loop dies on its first frame. Only own keys count.
  if (id !== null && Object.hasOwn(REGISTRY, id)) return REGISTRY[id];
  return REGISTRY.tank;
}