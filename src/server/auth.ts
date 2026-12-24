// The gate and the sign-in dance (design.md §Auth): opt-in by environment,
// enforced on every route when set. Unset, lights stays LAN-only with no
// auth, as it always has been.

import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  authorizationUrl,
  discoverEndpoints,
  exchangeCode,
  pkcePair,
  randomToken,
  verifyIdToken,
  type OidcClient,
  type OidcEndpoints,
} from './oidc';

/** The cookie a signed-in browser carries — and the SSE stream inherits. */
export const SESSION_COOKIE = 'lights_session';

// A sign-in attempt lives ten minutes: long enough to answer the provider,
// short enough that a leaked URL is not a key.
const LOGIN_TTL_MS = 10 * 60 * 1000;

/** What the environment said about auth (design.md §Auth). */
export interface AuthConfig extends OidcClient {
  issuer: string;
  /** How long a session lives, in hours. */
  sessionHours: number;
  /** Whether the session cookie carries Secure — https only. */
  cookieSecure: boolean;
}

/** The gate: the dance's own routes, and the session check for everything
 *  else. */
export interface Auth {
  /** Answer the request when it is one of the dance's routes (/login,
   *  /login/callback, /logout); true when it was. */
  handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean>;
  /** True when the request carries a live session. When not, the gate has
   *  already answered it — a redirect to sign in, or a quiet 401 on the
   *  stream. */
  admit(req: IncomingMessage, res: ServerResponse): boolean;
}

interface PendingLogin {
  verifier: string;
  nonce: string;
  next: string;
  expiresAt: number;
}

interface Session {
  expiresAt: number;
  who: string;
}

/** Read the auth settings from the environment. An unset issuer means auth
 *  is off — lights stays LAN-only. Half-set or unreadable stops the server
 *  plainly, the same habit as a missing credential. */
export function readAuthConfig(env: NodeJS.ProcessEnv, port: number): AuthConfig | null {
  const issuer = (env.LIGHTS_OIDC_ISSUER ?? '').trim();
  const clientId = (env.LIGHTS_OIDC_CLIENT_ID ?? '').trim();
  const clientSecret = (env.LIGHTS_OIDC_CLIENT_SECRET ?? '').trim();
  const publicUrl = (env.LIGHTS_PUBLIC_URL ?? '').trim();
  const sessionHoursRaw = (env.LIGHTS_SESSION_HOURS ?? '').trim();

  if (issuer === '') {
    const strays = [
      ['LIGHTS_OIDC_CLIENT_ID', clientId],
      ['LIGHTS_OIDC_CLIENT_SECRET', clientSecret],
      ['LIGHTS_PUBLIC_URL', publicUrl],
      ['LIGHTS_SESSION_HOURS', sessionHoursRaw],
    ].filter(([, value]) => value !== '');
    if (strays.length > 0) {
      throw new Error(
        `${strays.map(([name]) => name).join(', ')} ${strays.length === 1 ? 'is' : 'are'} set ` +
          'but LIGHTS_OIDC_ISSUER is not — lights reads auth as a whole or not at all',
      );
    }
    return null;
  }
  if (clientId === '') {
    throw new Error('LIGHTS_OIDC_ISSUER is set but LIGHTS_OIDC_CLIENT_ID is not');
  }
  requireHttpUrl(issuer, 'LIGHTS_OIDC_ISSUER');

  const base = publicUrl === '' ? `http://localhost:${port}` : publicUrl;
  requireHttpUrl(base, 'LIGHTS_PUBLIC_URL');

  let sessionHours = 168;
  if (sessionHoursRaw !== '') {
    const hours = Number(sessionHoursRaw);
    if (!Number.isFinite(hours) || hours <= 0) {
      throw new Error(
        `LIGHTS_SESSION_HOURS must be a number of hours above zero, got "${sessionHoursRaw}"`,
      );
    }
    sessionHours = hours;
  }

  const config: AuthConfig = {
    issuer,
    clientId,
    redirectUri: `${base.replace(/\/+$/, '')}/login/callback`,
    sessionHours,
    cookieSecure: base.startsWith('https://'),
  };
  if (clientSecret !== '') config.clientSecret = clientSecret;
  return config;
}

function requireHttpUrl(value: string, name: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} "${value}" is not a URL`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`${name} "${value}" must be an http or https URL`);
  }
}

/** Build the gate. Without endpoints, lights reads the provider's discovery
 *  document now — a provider lights cannot reach stops the server plainly,
 *  the same habit as a missing credential. */
export async function createAuth(config: AuthConfig, endpoints?: OidcEndpoints): Promise<Auth> {
  const provider = endpoints ?? (await discoverEndpoints(config.issuer));
  const client: OidcClient = {
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: config.redirectUri,
  };
  const sessions = new Map<string, Session>();
  const pending = new Map<string, PendingLogin>();

  function sessionFor(req: IncomingMessage): Session | null {
    const token = parseCookie(req.headers.cookie, SESSION_COOKIE);
    if (token === null) return null;
    const session = sessions.get(token);
    if (session === undefined) return null;
    if (session.expiresAt <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    return session;
  }

  async function handle(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
  ): Promise<boolean> {
    if (path === '/login') {
      startLogin(req, res);
      return true;
    }
    if (path === '/login/callback') {
      await finishLogin(req, res);
      return true;
    }
    if (path === '/logout') {
      logout(req, res);
      return true;
    }
    return false;
  }

  function admit(req: IncomingMessage, res: ServerResponse): boolean {
    if (sessionFor(req) !== null) return true;
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/stream') {
      // The stream cannot show a login page; it gets a quiet 401, and the
      // wall's next gentle reload signs in through the provider.
      res.writeHead(401, { 'Content-Type': 'text/plain' });
      res.end(req.method === 'GET' ? 'sign in required' : undefined);
      return false;
    }
    // Everything else is sent to sign in, carrying where it came from — so a
    // wall display returns to its own theme and kiosk params.
    const next = encodeURIComponent(req.url ?? '/');
    res.writeHead(302, { Location: `/login?next=${next}` }).end();
    return false;
  }

  function startLogin(req: IncomingMessage, res: ServerResponse): void {
    const now = Date.now();
    for (const [state, attempt] of pending) {
      if (attempt.expiresAt <= now) pending.delete(state);
    }
    const state = randomToken();
    const nonce = randomToken();
    const { verifier, challenge } = pkcePair();
    pending.set(state, {
      verifier,
      nonce,
      next: safeNext(queryParam(req, 'next')),
      expiresAt: now + LOGIN_TTL_MS,
    });
    const url = authorizationUrl(provider, client, { state, nonce, challenge });
    res.writeHead(302, { Location: url }).end();
  }

  async function finishLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const code = queryParam(req, 'code');
    const state = queryParam(req, 'state');
    if (code === null || state === null) {
      fail(req, res, 'the provider did not answer with a code');
      return;
    }
    const attempt = pending.get(state);
    // Single-use: the attempt is spent whether it reads or not.
    pending.delete(state);
    if (attempt === undefined || attempt.expiresAt <= Date.now()) {
      fail(req, res, 'that sign-in attempt is unknown or expired');
      return;
    }
    try {
      const idToken = await exchangeCode(provider, client, code, attempt.verifier);
      const claims = await verifyIdToken(idToken, provider.jwksUri, {
        issuer: config.issuer,
        clientId: config.clientId,
        nonce: attempt.nonce,
      });
      const who = claims.email ?? claims.name ?? claims.sub ?? 'someone';
      const token = randomToken();
      sessions.set(token, { expiresAt: Date.now() + config.sessionHours * 3_600_000, who });
      console.log(`lights: signed in as ${who}`);
      res.writeHead(302, {
        Location: attempt.next,
        'Set-Cookie': sessionCookie(token, config.sessionHours * 3600, config.cookieSecure),
      }).end();
    } catch (error) {
      fail(req, res, errorMessage(error));
    }
  }

  function logout(req: IncomingMessage, res: ServerResponse): void {
    const token = parseCookie(req.headers.cookie, SESSION_COOKIE);
    if (token !== null) sessions.delete(token);
    res.writeHead(302, {
      Location: '/',
      'Set-Cookie': clearedSessionCookie(config.cookieSecure),
    }).end();
  }

  return { handle, admit };
}

/** A sign-in that could not be completed: the reason goes to the log, and the
 *  browser gets a plain refusal — a reason can carry the provider's own words
 *  (a response body, a claim value), and those do not belong in a response. */
function fail(req: IncomingMessage, res: ServerResponse, reason: string): void {
  console.error(`lights: sign-in failed — ${reason}`);
  res.writeHead(401, { 'Content-Type': 'text/plain' });
  res.end(req.method === 'GET' ? 'sign-in failed: see the server log' : undefined);
}

/** Where the browser came from — only ever a same-origin path of printable
 *  characters, so a crafted ?next= cannot bounce the browser elsewhere. A
 *  browser strips tabs and newlines from a URL before parsing it, and Node
 *  carries a tab in a Location header, so "/<tab>/evil.test" would read as
 *  the protocol-relative "//evil.test" — control characters are refused
 *  outright, before the prefix checks (design.md §Auth). */
function safeNext(raw: string | null): string {
  if (raw === null || !/^\/[\x20-\x7e]*$/.test(raw)) return '/';
  if (raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  return raw;
}

function queryParam(req: IncomingMessage, name: string): string | null {
  const query = (req.url ?? '').split('?')[1] ?? '';
  return new URLSearchParams(query).get(name);
}

/** Read one cookie out of a Cookie header. */
export function parseCookie(header: string | undefined, name: string): string | null {
  if (header === undefined) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/** The session cookie: HttpOnly so no script reads it, SameSite=Lax so the
 *  stream inherits it but a cross-site form cannot ride it. */
export function sessionCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  const bits = [
    `${SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

/** The same cookie, expired. */
export function clearedSessionCookie(secure: boolean): string {
  const bits = [`${SESSION_COOKIE}=`, 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=0'];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}