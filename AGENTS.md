# AGENTS.md

## Project Overview

lights is a monitoring platform whose primary output is a view, not a dashboard:
it renders the status lights of your infrastructure as a night landscape — a
valley of flickering lights, or an aquarium. Node/TypeScript end to end: a
`node:http` server ingests monitoring state (synthetic, plus the Uptime Kuma,
Prometheus, and Beszel adapters), normalizes it into a shared world model,
and streams it over SSE to a Canvas 2D client. A theme is a full landscape
registered client-side and resolved from `?theme=`; the server never knows which
one is drawing. The target user glances at the estate and sees anomalies at a
look.

## Critical Rules

These cause security failures if violated:

- Credentials are never stored inline in config and never committed. They are
  supplied out-of-band — environment variables (e.g. `LIGHTS_KUMA_TOKEN`) or a
  gitignored `secrets.yml` — and config holds only a reference by name.
- The server holds source credentials and 0.1.0 is LAN-only with no auth. It must
  not be exposed beyond the LAN.

## Commands

- Install: `npm ci`
- Dev (view watch + server restart on change): `npm run dev`
- Build view bundle: `npm run build`
- Typecheck: `npm run typecheck`
- Test: `npm test`
- No lint or format tooling is configured — match the existing style.

## Project layout

- `src/server/` — `node:http` server: SSE stream, ingestion (synthetic
  generator and real-source adapters), transition diffing, and the short
  ring-buffer history the trends are read from.
- `src/shared/` — the world model (Source → Entity → Event), shared by server
  and view.
- `src/view/` — Canvas 2D client: world store, render loop, kiosk mode.
- `src/view/themes/` — one directory per scene (`valley/`, `tank/`), each
  registered behind the `Theme` interface.
- `public/` — static HTML plus the built view bundle (build output is
  gitignored).
- `scripts/dev.mjs` — dev runner: esbuild watch + `tsx watch` server.

## Naming conventions

- File names are lowercase camelCase (`synthetic.ts`, `kiosk.ts`) — no
  kebab-case.
- Tests are colocated with their module as `*.test.ts`.
- Theme directories are single lowercase words.

## Code conventions

- TypeScript strict, ESM (`"type": "module"`); `tsc --noEmit` is the check.
- Zero runtime dependencies is deliberate: `node:http` on the server, Canvas 2D
  in the view. Don't add frameworks or bundler ceremony. The one exception is a
  protocol client where a source doesn't speak HTTP — the Uptime Kuma adapter
  uses `socket.io-client` to speak Kuma's Socket.IO.
- Comments explain the rationale in their own words — the code and the docs are
  the justification, and comments must not point at them. A comment that cites
  a doc section (e.g. `design.md §Credentials`) drifts the moment the docs move,
  and the user-facing surface never justifies itself through text at all: log
  lines, the view's canvas, and the README speak plainly, without doc pointers.
- Architectural invariants worth preserving: the server stays theme-agnostic,
  placement is computed client-side and deterministically from the entity id,
  and only state transitions animate. Rationale lives in `design.md`.

## Testing

vitest. Full suite: `npm test` (passes with no tests). Single file:
`npx vitest run src/server/world.test.ts`. Tests deliberately cover only
generator determinism and transition diffing — where bugs would silently
corrupt the scene. Everything else is visual and untested by design; don't add
coverage for its own sake.

## Git

**Always commit directly to the current branch.** Never create feature branches
— all work is done on the active release branch (e.g. `0.2.0`) and never on
`main`. Do not use `git checkout -b` or `git switch -c` unless explicitly
asked.

Never use `git stash` to separate your changes from unrelated working-tree
changes; use `git stash push -- <paths>` or compare against a clean checkout
(`git worktree add`) so the user's in-progress work is not touched.

Commit subjects are narrative prose in the imperative ("Let the lit lights
shimmer in the valley air") — no conventional-commit prefixes. When work
completes a milestone item, check it off in `flows.md`.

## Docs

The root docs are the project's memory. Consult the one relevant to your task
and leave the rest alone.

- `design.md` — architecture decisions: stack, world model, ingestion,
  credentials, storage, streaming API.
- `flows.md` — milestones (0.1.0 → 0.5.0) and how the UI works; check items off as
  they land.
- `themes.md` — what each scene is and its roadmap; read before changing a
  theme.
- `UI.md` — visual principles and the UI smells to avoid; read before any view
  or visual work.

## MCP usage policy

MCP servers may be available, but consume context budget.

**Use MCP only when the task requires**:
- ticket lookup/update
- live API investigation for debugging integration or tool code
- verifying behavior

**Do not use MCP for:**
- codebase discovery (use local search instead)
- implementation pattern lookup (read the repo files)
- routine bugfixes, tests, or frontend work
- static configuration changes

When using MCP, prefer targeted lookups over broad listings.