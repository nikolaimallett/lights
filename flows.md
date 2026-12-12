# lights — Flows

> Milestones, and how the UI works.

For design choices (architecture, data model, ingestion, credentials), see
[`design.md`](design.md). For visual principles, see [`UI.md`](UI.md).

---

## Milestones

### v1 — The view, against synthetic data

The goal is to get the landscape right before wiring real data. Definition of
done:

- [ ] A Node/TypeScript server serving a Canvas 2D view.
- [ ] A synthetic data generator producing a plausible estate (dozens → hundreds of
      lights) with occasional state transitions.
- [ ] A composed scene with procedural placement and one theme (with palette tweaks).
- [ ] View-only interaction.
- [ ] Event-driven animation for state transitions.
- [ ] Wall-display (kiosk) mode.

Settled while planning:

- Tooling: npm, `tsx` for the server, `esbuild` for the view bundle, `node:http`
  with no framework; vitest for generator determinism and transition diffing.
- The generator produces multiple synthetic sources — one per district — so
  placement-by-source is exercised before real adapters land.
- Placement is computed client-side, deterministically from the entity id; the
  server stays theme-agnostic.
- Kiosk mode toggles with `k` or `?kiosk=1`; `Esc` exits.
- Roads and traffic are out of v1 — lights and terrain only.

### v2 — Real sources

- [ ] Uptime Kuma adapter (Socket.IO).
- [ ] Prometheus adapter.
- [ ] Beszel adapter.
- [ ] File-first source config (and a settings UI later).
- [ ] Short ring-buffer history for subtle trends.
- [ ] Roads and traffic from real data — ideally a network-tap source whose
      observed traffic types (broadcast, TCP, UDP) map to kinds of traffic.
- [ ] Weather / season / time-of-day shifts (motivated).

### v3 — Sharing it

lights stays LAN-only with no auth until this lands:

- [ ] An SSO flow for people who self-host lights and expose it beyond their LAN.

## How the UI works

### The scene

The landscape is the entire UI. There are no cards, sidebars, or chrome.

- **Composed framing.** The whole estate is visible at once. No pan or zoom in v1.
- **Procedural placement.** Lights are placed by a rule tied to the scene/theme —
  not by hand, and not on a grid.
- **Theme = scene.** A theme is a full landscape (terrain, palette, lighting), not
  a color swap. Themes support palette tweaks.
- **One light, three channels.** Every entity is the same light shape; what it means
  is carried by three independent channels. **Placement** says which district it lives
  in — which source it came from. **Brightness and pulse** say its status. **Hue** says
  its trend: warm reads as good, cold as bad (the coziness rule, in [`UI.md`](UI.md)).
  Hosts never look different from services.
- **Roads and traffic are real data.** They move only when the underlying metric
  moves.
- **Motion is event-driven.** Only state transitions animate.

### Flows

1. **First run.** The server starts, generates the estate (synthetic in v1), places
   lights procedurally, and renders the scene.
2. **Daily.** You open the view. The landscape reflects the estate; anomalies are
   visible at a glance.
3. **Incident.** A state transition fires. The landscape responds with motivated
   motion — a light goes out, traffic stops.
4. **Maintenance (v2).** You edit the source config and reload. The file remains
   the source of truth.

### Interaction

v1 is **view only** — it shows the estate and nothing else. Hover and click detail
are deferred; if they return, they must stay quiet and retreat when not in use.

### Wall-display (kiosk) mode

The same scene, full-screen, with no chrome and no interaction. Toggled with `k`
or `?kiosk=1`; `Esc` exits. The cursor hides when idle, and the page reloads
gently every few hours so a wall display never accumulates drift. It is meant to
sit on a wall and be looked at.