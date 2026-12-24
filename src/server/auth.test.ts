// The gate and the dance, tested where a bug would silently let the wrong
// browser in: the environment reading, the cookie, the session check, and a
// whole sign-in against a provider that vouches with a real signature.

import { createSign, generateKeyPairSync } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAuth,
  clearedSessionCookie,
  parseCookie,
  readAuthConfig,
  SESSION_COOKIE,
  sessionCookie,
  type Auth,
  type AuthConfig,
} from './auth';
import type { OidcEndpoints } from './oidc';

const ISSUER = 'https://id.test';
const CLIENT_ID = 'lights';
const ENDPOINTS: OidcEndpoints = {
  authorizationEndpoint: `${ISSUER}/authorize`,
  tokenEndpoint: `${ISSUER}/token`,
  jwksUri: `${ISSUER}/keys`,
};

const BASE: AuthConfig = {
  issuer: ISSUER,
  clientId: CLIENT_ID,
  redirectUri: 'http://localhost:3000/login/callback',
  sessionHours: 168,
  cookieSecure: false,
};

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const JWK = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function idToken(claims: Record<string, unknown>): string {
  const signingInput = `${encode({ alg: 'RS256', kid: 'test-key' })}.${encode(claims)}`;
  const signature = createSign('RSA-SHA256')
    .update(signingInput)
    .sign(privateKey)
    .toString('base64url');
  return `${signingInput}.${signature}`;
}

/** The provider vouches for whoever began the dance: the token carries the
 *  nonce lights asked for, and whatever claims the test overrides. */
function stubTokenAndKeys(nonce: string, claims: Record<string, unknown> = {}): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === ENDPOINTS.jwksUri) return json({ keys: [JWK] });
      if (url === ENDPOINTS.tokenEndpoint) {
        return json({
          id_token: idToken({
            iss: ISSUER,
            aud: CLIENT_ID,
            exp: Math.floor(Date.now() / 1000) + 600,
            nonce,
            sub: 'user-1',
            email: 'someone@example.test',
            ...claims,
          }),
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }),
  );
}

function req(url: string, cookie?: string, method = 'GET'): IncomingMessage {
  return {
    method,
    url,
    headers: cookie === undefined ? {} : { cookie },
  } as unknown as IncomingMessage;
}

interface Answered {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function res(): ServerResponse & Answered {
  const answered = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: '',
    writeHead(status: number, headers?: Record<string, string>) {
      answered.statusCode = status;
      if (headers !== undefined) Object.assign(answered.headers, headers);
      return this;
    },
    end(body?: string) {
      answered.body = body ?? '';
      return this;
    },
  };
  return answered as unknown as ServerResponse & Answered;
}

/** Begin the dance, and read the state and nonce lights sent to the
 *  provider. */
async function beginLogin(auth: Auth, url = '/login'): Promise<{ state: string; nonce: string }> {
  const answered = res();
  expect(await auth.handle(req(url), answered, url.split('?')[0])).toBe(true);
  expect(answered.statusCode).toBe(302);
  const params = new URL(answered.headers.Location).searchParams;
  const state = params.get('state');
  const nonce = params.get('nonce');
  if (state === null || nonce === null) throw new Error('the dance sent no state or nonce');
  return { state, nonce };
}

async function completeLogin(auth: Auth, state: string): Promise<ServerResponse & Answered> {
  const answered = res();
  await auth.handle(
    req(`/login/callback?code=code-1&state=${state}`),
    answered,
    '/login/callback',
  );
  return answered;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readAuthConfig', () => {
  it('is off when the issuer is unset', () => {
    expect(readAuthConfig({}, 3000)).toBeNull();
  });

  it('stops when auth is half-set, in either direction', () => {
    expect(() => readAuthConfig({ LIGHTS_OIDC_CLIENT_ID: CLIENT_ID }, 3000)).toThrow(
      /LIGHTS_OIDC_ISSUER is not/,
    );
    expect(() => readAuthConfig({ LIGHTS_OIDC_ISSUER: ISSUER }, 3000)).toThrow(
      /LIGHTS_OIDC_CLIENT_ID is not/,
    );
  });

  it('reads the defaults', () => {
    expect(
      readAuthConfig({ LIGHTS_OIDC_ISSUER: ISSUER, LIGHTS_OIDC_CLIENT_ID: CLIENT_ID }, 3000),
    ).toEqual({
      issuer: ISSUER,
      clientId: CLIENT_ID,
      redirectUri: 'http://localhost:3000/login/callback',
      sessionHours: 168,
      cookieSecure: false,
    });
  });

  it('builds the redirect from the public URL, and secures the cookie on https', () => {
    expect(
      readAuthConfig(
        {
          LIGHTS_OIDC_ISSUER: ISSUER,
          LIGHTS_OIDC_CLIENT_ID: CLIENT_ID,
          LIGHTS_PUBLIC_URL: 'https://lights.example.test/',
          LIGHTS_OIDC_CLIENT_SECRET: 'shh',
          LIGHTS_SESSION_HOURS: '12',
        },
        3000,
      ),
    ).toEqual({
      issuer: ISSUER,
      clientId: CLIENT_ID,
      clientSecret: 'shh',
      redirectUri: 'https://lights.example.test/login/callback',
      sessionHours: 12,
      cookieSecure: true,
    });
  });

  it('stops on settings it cannot read', () => {
    const base = { LIGHTS_OIDC_ISSUER: ISSUER, LIGHTS_OIDC_CLIENT_ID: CLIENT_ID };
    expect(() => readAuthConfig({ ...base, LIGHTS_SESSION_HOURS: 'soon' }, 3000)).toThrow(
      /LIGHTS_SESSION_HOURS/,
    );
    expect(() => readAuthConfig({ ...base, LIGHTS_PUBLIC_URL: 'lights' }, 3000)).toThrow(
      /LIGHTS_PUBLIC_URL/,
    );
    expect(() => readAuthConfig({ ...base, LIGHTS_OIDC_ISSUER: 'not a url' }, 3000)).toThrow(
      /LIGHTS_OIDC_ISSUER/,
    );
  });
});

describe('the cookie', () => {
  it('reads one cookie out of the header', () => {
    expect(parseCookie(`other=1; ${SESSION_COOKIE}=abc; third=2`, SESSION_COOKIE)).toBe('abc');
    expect(parseCookie('other=1', SESSION_COOKIE)).toBeNull();
    expect(parseCookie(undefined, SESSION_COOKIE)).toBeNull();
  });

  it('writes the session cookie with its flags', () => {
    expect(sessionCookie('abc', 600, false)).toBe(
      'lights_session=abc; HttpOnly; SameSite=Lax; Path=/; Max-Age=600',
    );
    expect(sessionCookie('abc', 600, true)).toContain('Secure');
    expect(clearedSessionCookie(false)).toContain('Max-Age=0');
    expect(clearedSessionCookie(true)).toContain('Secure');
  });
});

describe('the gate', () => {
  it('sends everything but the stream to sign in, and the stream to a quiet 401', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);

    const page = res();
    expect(auth.admit(req('/?theme=valley&kiosk=1'), page)).toBe(false);
    expect(page.statusCode).toBe(302);
    expect(page.headers.Location).toBe(`/login?next=${encodeURIComponent('/?theme=valley&kiosk=1')}`);

    const stream = res();
    expect(auth.admit(req('/stream'), stream)).toBe(false);
    expect(stream.statusCode).toBe(401);
    expect(stream.body).toBe('sign in required');

    // A HEAD gets the answer and no body, the same habit as the stream itself.
    const head = res();
    expect(auth.admit(req('/stream', undefined, 'HEAD'), head)).toBe(false);
    expect(head.statusCode).toBe(401);
    expect(head.body).toBe('');
  });

  it('leaves everything else to the gate', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);
    const answered = res();
    expect(await auth.handle(req('/'), answered, '/')).toBe(false);
    expect(answered.statusCode).toBe(0);
  });

  it('refuses a callback with nothing to spend', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);
    const answered = res();
    await auth.handle(req('/login/callback'), answered, '/login/callback');
    expect(answered.statusCode).toBe(401);
  });
});

describe('the dance', () => {
  it('signs in through the provider and lets the session through', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);
    const { state, nonce } = await beginLogin(auth);
    stubTokenAndKeys(nonce);

    const back = await completeLogin(auth, state);
    expect(back.statusCode).toBe(302);
    expect(back.headers.Location).toBe('/');
    const cookie = back.headers['Set-Cookie'];
    expect(cookie).toContain(`${SESSION_COOKIE}=`);
    expect(cookie).toContain('HttpOnly');

    expect(auth.admit(req('/', cookie.split(';')[0]), res())).toBe(true);
  });

  it('spends the attempt: one state, one sign-in', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);
    const { state, nonce } = await beginLogin(auth);
    stubTokenAndKeys(nonce);

    expect((await completeLogin(auth, state)).statusCode).toBe(302);
    const again = await completeLogin(auth, state);
    expect(again.statusCode).toBe(401);
    // The browser gets a plain refusal; the reason rides the log alone.
    expect(again.body).toBe('sign-in failed: see the server log');
  });

  it('lets an attempt expire', async () => {
    vi.useFakeTimers();
    try {
      const auth = await createAuth(BASE, ENDPOINTS);
      const { state, nonce } = await beginLogin(auth);
      vi.advanceTimersByTime(11 * 60 * 1000);
      stubTokenAndKeys(nonce);
      expect((await completeLogin(auth, state)).statusCode).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the browser where it came from, and only where it came from', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);

    // A wall display's own URL survives the dance...
    const wall = await beginLogin(auth, '/login?next=%2F%3Ftheme%3Dvalley%26kiosk%3D1');
    stubTokenAndKeys(wall.nonce);
    expect((await completeLogin(auth, wall.state)).headers.Location).toBe(
      '/?theme=valley&kiosk=1',
    );

    // ...but a crafted one cannot bounce the browser elsewhere.
    const evil = await beginLogin(auth, '/login?next=%2F%2Fevil.example.test');
    stubTokenAndKeys(evil.nonce);
    expect((await completeLogin(auth, evil.state)).headers.Location).toBe('/');
  });

  it('refuses a next that hides a bounce in control characters', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);

    // A browser strips tabs and newlines from a URL before parsing it, so
    // "/<tab>/evil.example.test" would read as "//evil.example.test" — and a
    // CRLF pair would ride into the response as a second header. Both are
    // refused outright, whatever the prefix looks like.
    for (const next of ['/\t/evil.example.test', '/\r\nX-Evil: 1', '/\n/evil.example.test']) {
      const attempt = await beginLogin(auth, `/login?next=${encodeURIComponent(next)}`);
      stubTokenAndKeys(attempt.nonce);
      expect((await completeLogin(auth, attempt.state)).headers.Location).toBe('/');
    }
  });

  it('logs out: the session goes, and the cookie goes with it', async () => {
    const auth = await createAuth(BASE, ENDPOINTS);
    const { state, nonce } = await beginLogin(auth);
    stubTokenAndKeys(nonce);
    const cookie = (await completeLogin(auth, state)).headers['Set-Cookie'].split(';')[0];

    const out = res();
    await auth.handle(req('/logout', cookie), out, '/logout');
    expect(out.statusCode).toBe(302);
    expect(out.headers.Location).toBe('/');
    expect(out.headers['Set-Cookie']).toContain('Max-Age=0');

    expect(auth.admit(req('/', cookie), res())).toBe(false);
  });
});