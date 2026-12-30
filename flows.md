# lights — Flows

> Milestones, and how the UI works.

For design choices (architecture, data model, ingestion, credentials), see
[`design.md`](design.md). For visual principles, see [`UI.md`](UI.md).

---

## Milestones

> Milestone numbers match the release branches (`0.x.y`). Each scene is a
> minor bump — the valley is 0.1.x, the aquarium 0.2.0.

### 0.1.0 — The view, against synthetic data

The goal is to get the landscape right before wiring real data. Definition of
done:

- [x] A Node/TypeScript server serving a Canvas 2D view.
- [x] A synthetic data generator producing a plausible estate (dozens → hundreds of
      lights) with occasional state transitions.
- [x] A composed scene with procedural placement and one theme (with palette tweaks).
- [x] View-only interaction.
- [x] Event-driven animation for state transitions.
- [x] Wall-display (kiosk) mode.

Settled while planning:

- Tooling: npm, `tsx` for the server, `esbuild` for the view bundle, `node:http`
  with no framework; vitest for generator determinism and transition diffing.
- The generator produces multiple synthetic sources — one per district — so
  placement-by-source is exercised before real adapters land.
- Placement is computed client-side, deterministically from the entity id; the
  server stays theme-agnostic.
- Kiosk mode toggles with `k` or `?kiosk=1`; `Esc` exits.
- Roads and traffic are out of 0.1.0 — lights and terrain only.

### 0.1.1 — Look-and-feel polish

Post-0.1.0 tuning of how the landscape reads. None of these block 0.1.0.

- [x] **Monochrome.** Every lit light was the same warm color. Each now picks a
      color temperature deterministically from its id — deep sodium amber through
      pale warm white — so the estate reads as many lights, not one repeated. All
      anchors stay warm; the coziness rule still holds.
- [x] **Bleed.** The bloom is too wide — adjacent lights smear together and stop
      reading as distinct points. Tighten the halo so each light stays its own.
- [x] **Ember presence.** `down` is still hard to spot; the ember needs enough
      presence to be findable at a glance.
- [x] **Twinkle.** Lights read too solid and cartoon-y. They now shimmer faintly
      — the way distant lights waver in valley air, or stars twinkle. Resolved as
      atmosphere (part of the scene's lighting), not state-driven motion: see
      "Motion is event-driven" below and the shimmer rule in UI.md.

### 0.2.0 — A second scene: the aquarium

- [x] A theme registry: scenes register behind one interface; the valley is
      theme one, the aquarium theme two; `?theme=` picks one and an unknown
      value falls back quietly.
- [x] A `probe` on the world model — how an entity is monitored — assigned by
      the synthetic generator; `kind` stays non-visual.
- [x] The aquarium: water, gravel, flora; species read the probe, coloration
      is the individual's (id-derived, meaningless, stable across reloads),
      swim speed is bent by trend, a dead service is belly-up on the gravel.
- [x] Wall-display mode in the aquarium: `?theme=tank&kiosk=1`.

### 0.3.0 — Real sources

- [x] Uptime Kuma adapter (Socket.IO).
- [x] Prometheus adapter.
- [x] Beszel adapter.
- [x] File-first source config (and a settings UI later).
- [x] Short ring-buffer history for subtle trends.
- [x] Weather / season / time-of-day shifts (motivated).
- [x] The world model grows `tags` (from Uptime Kuma monitor tags), so the
      aquarium's schools can follow tagged groups — "related" would mean a
      shared tag, not only a shared species.
- [x] Hover and click detail: a quiet label names the light under the pointer,
      and a click reads it out — source, kind, probe, tags, status, and the
      metrics it carries — drawn on the canvas and retreating when not in use.
      Kiosk mode stays interaction-free.
- [x] The selected light is marked in the scene — a faint ring that follows
      the tank's fish as they swim — so a pinned light stays findable while
      its readout is open.

### 0.4.0 — Sharing it

lights was LAN-only with no auth until this landed:

- [x] An opt-in auth gate — configured by environment, enforced on every
      route when set; unset keeps the LAN-only behavior.
- [x] An OIDC sign-in flow (authorization code + PKCE) against any
      OIDC-compliant provider, with in-memory sessions carried by an HttpOnly
      cookie the SSE stream inherits.
- [x] A quiet 401 on `/stream` when the session is gone — the view reloads the
      wall at once, and the provider signs it back in.
- [x] design.md §Auth rewritten; README's exposure warning updated.

### 0.5.0 — Roads and traffic

- [x] The skyline: a night city seen from across the water — boroughs read the
      district, windows carry the estate, brightness carries status, hue
      carries trend. Registered as `?theme=skyline`; the aquarium stays the
      default scene.
- [x] Roads and traffic from real data — the synthetic estate's tap observes
      traffic (broadcast, TCP, UDP), and the skyline's streets read each count
      as a kind of vehicle. They move only when the metric moves.

The real network-tap source this milestone was carried waiting for is deferred:
until it lands, a real-source install reads no traffic and its roads stay
quiet. It is recorded as a follow-up in design.md §Network tap, not a 0.5.0
item.

## How the UI works

### The scene

The landscape is the entire UI. There are no cards, sidebars, or chrome.

- **Composed framing.** The whole estate is visible at once. No pan or zoom in 0.1.0.
- **Procedural placement.** Lights are placed by a rule tied to the scene/theme —
  not by hand, and not on a grid.
- **Theme = scene.** A theme is a full landscape (terrain, palette, lighting), not
  a color swap. Themes support palette tweaks.
- **Scenes are swappable.** The view resolves a scene from `?theme=` — the
  aquarium by default, the valley or the skyline on request. The server never
  knows which one is drawing. Per-theme roadmaps live in
  [`themes.md`](themes.md).
- **One light, three channels.** Every entity is the same light shape; what it means
  is carried by three independent channels. **Placement** says which district it lives
  in — which source it came from. **Brightness and pulse** say its status. **Hue** says
  its trend: warm reads as good, cold as bad (the coziness rule, in [`UI.md`](UI.md)).
  Hosts never look different from services.
- **The aquarium reads its own channels.** Species come from the monitor type
  (`probe`); coloration is the individual's and means nothing; swim speed is
  the trend channel; posture is the status channel. A dead service is
  belly-up on the gravel — the ember rule's tank equivalent.
- **Roads and traffic are real data.** They move only when the underlying metric
  moves.
- **Motion is event-driven.** Only state transitions animate. The one exception
  is the atmospheric shimmer (0.1.1): a faint twinkle on lit lights, part of how
  the light is drawn — texture, not a signal. It carries no state. In a scene
  whose medium is motion — the aquarium — the creature's own movement is its
  rendering, and what matters is that its rate is driven by real data; water
  texture (caustics, swaying kelp) is the tank's shimmer.

### The environment

The sky follows the clock and the season follows the calendar — two motivated
shifts, each driven by real data or a deliberate, named rule (UI.md: every
environmental element is motivated). The valley is the open scene, so it
carries them: its sky interpolates through the day by the wall clock, tinted by
the season. The aquarium is underwater and indoors, so none of these reach it
and it draws the same tank at every hour. The environment is the view's reading
of the wall clock; the server stays theme-agnostic and knows nothing of it.

### Flows

1. **First run.** The server starts, generates the estate (synthetic in 0.1.0), places
   lights procedurally, and renders the scene.
2. **Daily.** You open the view. The landscape reflects the estate; anomalies are
   visible at a glance.
3. **Incident.** A state transition fires. The landscape responds with motivated
   motion — a light goes out. The roads keep their own reading: traffic is the
   tap's observation, not the estate's status.
4. **Maintenance (0.3.0).** You edit the source config and reload. The file remains
   the source of truth.

### Interaction

0.1.0 is **view only** — it shows the estate and nothing else. Hover and click
detail returned in 0.3.0: they stay quiet, drawn on the canvas, and retreat
when not in use. Kiosk mode stays interaction-free.

### Wall-display (kiosk) mode

The same scene, full-screen, with no chrome and no interaction. Toggled with `k`
or `?kiosk=1`; `Esc` exits. The cursor hides when idle, and the page reloads
gently every few hours so a wall display never accumulates drift. It is meant to
sit on a wall and be looked at.