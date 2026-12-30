# lights — Design

> A monitoring platform whose primary output is a view, not a dashboard.
> It renders the status lights of your infrastructure as a night landscape.

This file records the design choices: architecture, data model, ingestion,
credentials, configuration, storage, and the streaming API. For milestones and how
the UI behaves, see [`flows.md`](flows.md). For visual principles, see
[`UI.md`](UI.md).

The docs are the justification, and they stand alone: code comments explain
rationale in their own words rather than citing a doc section — a citation
drifts the moment the docs move — and the user-facing surface never justifies
itself through text at all. Log lines, the view's canvas, and the README speak
plainly, without doc pointers.

---

## Stack

| Concern | Choice | Why |
| :--- | :--- | :--- |
| Language | Node / TypeScript | One language front and back; the world model is shared between server and view. |
| Rendering | Canvas 2D | Plenty for many animated lights with glow. WebGL is overkill for the 0.1.0 scene; SVG/DOM chokes on animated lights. |
| Transport | SSE | The view is a one-way stream of state. SSE is simpler than WebSocket and reconnects on its own. WebSocket shows up on the ingestion side (Uptime Kuma's Socket.IO), not the view. |
| Server | `node:http`, no framework | It serves a static page and one SSE endpoint. A framework is surplus machinery for that. |
| Build | npm + `tsx` + `esbuild` | `tsx` runs the server's TypeScript directly; `esbuild` bundles the view. No bundler ceremony for a single canvas file. |
| Tests | vitest, minimal | Generator determinism and transition diffing are where bugs would silently corrupt the scene. Everything else is visual. |

## Architecture

A small server does three things:

1. **Ingests** state from configured sources — or, in 0.1.0, generates synthetic state.
2. **Normalizes** everything into a shared world model.
3. **Serves** the view and streams state changes to it.

The view is only a client of the stream. It holds no source credentials and makes
no direct calls to the monitoring tools; the server is the single point of
ingestion.

The view resolves its scene from `?theme=` — a theme is a full landscape
registered client-side (terrain, lighting, placement, motion), and the server
never knows which one is drawing.

```
[sources] --poll/push--> [server: ingest + normalize] --SSE/WS--> [view: Canvas 2D]
```

## World model

Three concepts, in order of abstraction: **Source → Entity → Event.**

### Source

A configured connection to a monitoring tool (or, in 0.1.0, the synthetic generator).

| Field | Notes |
| :--- | :--- |
| `id` | Stable identifier. |
| `type` | `uptime-kuma` / `prometheus` / `beszel` / `synthetic`. |
| `url` | Base URL of the source. |
| `credentials` | A *reference* to credentials, never inline. See [Credentials](#credentials). |
| `interval` | Poll interval. Kuma is real-time over Socket.IO and ignores this. |
| `queries` | PromQL expressions to run; prometheus sources only. |

### Entity

The smallest thing that gets a light.

| Field | Notes |
| :--- | :--- |
| `id` | Stable identifier, derived from source + native id. |
| `source` | Which source produced it. |
| `name` | Human-readable label. |
| `kind` | `host` / `service` / `endpoint` / `query`. Metadata, not a visual channel — hosts and services get the same light. |
| `probe` | How the entity is monitored — `ping` / `http` / `tcp` / `dns`. Optional; the aquarium reads it as fish species, the valley ignores it. |
| `tags` | Tags carried from the source, as plain strings. A shared tag means "related" to a scene that groups by it (flows.md 0.3.0); optional, and off the canvas when absent. |
| `status` | `up` / `down` / `pending` / `maintenance` / `degraded` / `unknown`. A `degraded` light is lit but unwell — running, yet the source reports it failing. |
| `metrics` | Optional key/value. Keys carry their unit — `latencyMs`, `cpuPct`, `memoryMb`; a value lights cannot read a unit for (a PromQL value) stays bare. |
| `placement` | Scene-specific position. Computed client-side, deterministically from the entity id, and tied to the theme — the server stays theme-agnostic. Not stored by the user. |

### Event

A state transition. The only thing allowed to animate.

| Field | Notes |
| :--- | :--- |
| `entityId` | Which entity changed. |
| `from` / `to` | The statuses involved. |
| `at` | Timestamp. |
| `delta` | Optional metric change that motivated the transition. |

Beyond these three the world carries one more channel: the **traffic** a tap
observes, a count per kind. It is not an entity — an entity is the smallest
thing that gets a light — it rides the snapshot as world data, and a scene
with roads is what reads it (§Network tap).

## Ingestion

One adapter per source. Each adapter connects, discovers entities, maps them to
the world model, diffs against the previous state, and emits events on
transitions.

The server holds one world — the merged entity set every adapter contributes
to. Each tick refreshes the adapters, merges their sets, and diffs; a source's
first sighting is adopted silently, because an estate arriving is not a
thousand transitions. Entities that leave an adapter's set leave the world
without an event — the view resyncs from the next snapshot.

In 0.1.0 the only source is the synthetic generator, but it produces **multiple
synthetic sources** — one per district — so placement-by-source is exercised
exactly as it will be with real adapters. The generator also lets each
entity's latency drift around a slow baseline and exposes that drift as a
`trend` metric — the signal behind the view's hue channel.

### Uptime Kuma — Socket.IO

Connect over Socket.IO and authenticate (`login` with username/password, or
`loginByToken` with a JWT). Subscribe to the monitor list and heartbeat/status
events; each monitor becomes an entity.

> Socket.IO is Uptime Kuma's private, real-time interface — not a stable REST API.
> It is the chosen path for real-time state. Fallbacks if it ever breaks: poll the
> public status-page JSON (no auth, but only published monitors), or scrape
> `/metrics`.

### Prometheus — HTTP API

Run configured PromQL queries against `/api/v1/query` (and `/api/v1/query_range`
for history). Each query result becomes an entity/state.

> Resolution: lights queries Prometheus directly via its HTTP API — the stable,
> standard surface. Grafana is a visualization layer over a store like Prometheus; we
> don't route through it. Prometheus is supported as a source even for operators who
> don't run it today.

### Beszel — PocketBase REST

Authenticate with a PocketBase user token — issued out-of-band from the
account's email and password — then read the `systems`, `system_stats`, and
`containers` collections. Each system becomes an entity, and each container
becomes one too: a service tagged with the stack it belongs to (a best-effort
name prefix — Beszel exposes no stack) and the host it runs on. A container
whose healthcheck fails reads as `degraded` — lit but unwell. Note the agent's
universal token is not one: it authenticates agents and reads empty everywhere
else.

> Beszel's API structure can change between minor releases; lights is pinned
> to 0.21.x, the latest stable when 0.3.0 landed — re-check on upgrade.

### Network tap — 0.5.0

Roads and traffic are real data, and the ideal source is a network tap:
observed traffic types — broadcast, TCP, UDP — map to kinds of traffic on the
roads. The roads got their scene in 0.5.0 (themes.md: the skyline), and the
traffic channel ships with the synthetic estate standing in for the tap: the
generator observes a count per kind and the world carries it on the snapshot.
The real tap is deferred — until it lands, a real-source install reads no
traffic and its roads stay quiet. An adapter that reads traffic and no entities
is the shape a tap will take; the `Adapter` seam already carries it.

## Credentials

Credentials are never stored inline in the source config and never committed. They
are supplied out-of-band and referenced by name.

- **Preferred:** environment variables (e.g. `LIGHTS_KUMA_TOKEN`,
  `LIGHTS_BESZEL_TOKEN`).
- **Alternative:** a gitignored `secrets.yml` that the config points at.

The config holds a reference (`credentials: kuma`); the server resolves it at
runtime. This keeps secrets out of version control and lets the same config work
across machines.

## Auth

lights is **LAN-only with no auth** by default: the view is read-only and
shows nothing but status, so there's nothing sensitive to protect on a trusted
network. The server still holds source credentials (see
[Credentials](#credentials)), so an unconfigured server should not be exposed
beyond the LAN.

**0.4.0 — Sharing it.** An SSO flow, opt-in by environment, for people who
self-host lights and expose it beyond their LAN: set `LIGHTS_OIDC_ISSUER` and
lights becomes an OIDC relying party.

- **Configuration** is the environment, like credentials: `LIGHTS_OIDC_ISSUER`
  turns auth on, `LIGHTS_OIDC_CLIENT_ID` says who lights is,
  `LIGHTS_OIDC_CLIENT_SECRET` is optional (absent, lights is a PKCE-only
  public client), `LIGHTS_PUBLIC_URL` is the base the redirect URI is built
  from, and `LIGHTS_SESSION_HOURS` sets session lifetime (default 168).
  Half-set or unreadable stops the server plainly — the same habit as a
  missing credential. Behind a reverse proxy, `LIGHTS_PUBLIC_URL` is the URL
  the browser sees: the session cookie carries `Secure` when that URL is
  https, so set it whenever TLS ends at the proxy — and a path prefix only
  works if the proxy strips it before the request reaches lights.
- **The flow** is authorization code + PKCE against any OIDC-compliant
  provider (Authentik, Keycloak, Auth0, …). `/login` starts it,
  `/login/callback` finishes, `/logout` ends the session. The id_token is
  verified against the provider's keys (RS256, ES256) with `node:crypto` — no
  dependencies. The request asks for the `openid` scope alone; the email and
  name claims ride along when the provider grants them.
- **Sessions** are in memory: a restart signs everyone out, and a dead session
  re-signs-in through the provider. The cookie is HttpOnly, SameSite=Lax, and
  rides the SSE stream automatically — EventSource sends it, so the view needs
  no change to stay signed in. A session that dies mid-flight gets the quiet
  401 on the stream, which fails the EventSource for good (a non-200 answer
  ends the stream; the HTML spec allows no reconnect) — so the view reloads
  the wall at once and the gate signs it back in. A browser that will not keep
  the cookie earns one reload per tab, not a loop.
- **The gate** answers every route when auth is on: a missing session redirects
  to `/login?next=…` — so a wall display comes back to its own theme and kiosk
  params — and the stream gets a quiet 401 instead, because EventSource cannot
  show a login page.

## Configuration

File-first. Sources — and later theme/placement preferences — live in a config
file that is the source of truth: `lights.toml` at the repo root, gitignored
because it encodes an estate's topology, with `lights.example.toml` committed
as the documented shape. `LIGHTS_CONFIG` points the server elsewhere if needed.
lights reads a deliberate TOML subset — `[[source]]` tables of strings, numbers
and string arrays — and stops plainly when the file or the environment is
misconfigured. A settings UI comes later; the file stays authoritative until
then.

A source's `credentials` reference resolves at startup to a
`LIGHTS_<NAME>_TOKEN` environment variable; a missing one stops the server.

Placement is *not* configured per-entity by the user: it is generated
procedurally and tied to the scene/theme.

## Storage

0.1.0 keeps only current state plus the event stream in memory. Nothing is persisted.

0.3.0 adds a short ring buffer — the last 48h of state and metrics per entity,
sampled once a minute — to support subtle trends. It is in memory, not SQLite:
the buffer is short, the estate is small, and nothing outlives the process, so a
database would be ceremony. A light's trend is read from its own history — the
recent readings against the baseline they came from — for the metrics whose
direction lights can read (a latency, a load); a metric it cannot (a PromQL
value, a busy-but-healthy CPU) leaves the light neutral rather than guessing.

## Streaming API

The server streams state to the view. In 0.1.0 the stream carries:

- The current set of entities (with status + metrics).
- Events as they fire.

Transport is SSE. The shape:

- `snapshot` — sent on every connect: the full current entity set, and the
  traffic a tap observed when any source reads any. A reconnect resyncs this
  way; there is no replay buffer and no `Last-Event-ID` in 0.1.0. It is re-sent
  about every 30s too, so the trend behind the hue channel stays current on a
  wall display that never reconnects.
- `transition` — one per state change.
- A heartbeat comment every ~25s keeps idle connections alive.

Exact payload fields are an implementation detail.

## Open decisions

The original open list is settled and folded in above: transport is SSE,
Prometheus is queried directly, Beszel is pinned to 0.21.x, auth is LAN-only
with opt-in SSO from 0.4.0, and the light encoding is recorded in
[`UI.md`](UI.md) §6 and [`flows.md`](flows.md).
