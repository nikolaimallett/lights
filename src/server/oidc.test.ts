// The OIDC pieces, tested where a bug would silently let the wrong browser
// in: the PKCE pair, the authorization URL, discovery, the token exchange,
// and the id_token's signature and claims.

import { createHash, createSign, generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

const ISSUER = 'https://id.test';
const CLIENT_ID = 'lights';
const ENDPOINTS: OidcEndpoints = {
  authorizationEndpoint: `${ISSUER}/authorize`,
  tokenEndpoint: `${ISSUER}/token`,
  jwksUri: `${ISSUER}/keys`,
};
const CLIENT: OidcClient = {
  clientId: CLIENT_ID,
  redirectUri: 'http://localhost:3000/login/callback',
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

function freshClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: ISSUER,
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce: 'nonce-1',
    sub: 'user-1',
    email: 'someone@example.test',
    ...overrides,
  };
}

function stubKeysAndToken(claims: Record<string, unknown> = {}): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === ENDPOINTS.jwksUri) return json({ keys: [JWK] });
      if (url === ENDPOINTS.tokenEndpoint) return json({ id_token: idToken(freshClaims(claims)) });
      throw new Error(`unexpected fetch: ${url}`);
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('randomToken and pkcePair', () => {
  it('makes URL-safe tokens of the right shape', () => {
    const token = randomToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(randomToken(16)).toHaveLength(22); // 16 bytes, base64url without padding
  });

  it('pairs a verifier with the sha256 of itself', () => {
    const { verifier, challenge } = pkcePair();
    expect(verifier).toHaveLength(43); // 32 bytes, base64url without padding
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(pkcePair().verifier).not.toBe(verifier);
  });
});

describe('authorizationUrl', () => {
  it('asks for a code, with state, nonce, and the PKCE challenge', () => {
    const url = new URL(
      authorizationUrl(ENDPOINTS, CLIENT, { state: 'st', nonce: 'no', challenge: 'ch' }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/authorize`);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(CLIENT.redirectUri);
    expect(url.searchParams.get('scope')).toBe('openid');
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.get('nonce')).toBe('no');
    expect(url.searchParams.get('code_challenge')).toBe('ch');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });
});

describe('discoverEndpoints', () => {
  it('reads the three endpoints out of the document', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          issuer: ISSUER,
          authorization_endpoint: ENDPOINTS.authorizationEndpoint,
          token_endpoint: ENDPOINTS.tokenEndpoint,
          jwks_uri: ENDPOINTS.jwksUri,
        }),
      ),
    );
    expect(await discoverEndpoints(ISSUER)).toEqual(ENDPOINTS);
  });

  it('stops when the document is not there', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    await expect(discoverEndpoints(ISSUER)).rejects.toThrow(/answered 404/);
  });

  it('stops when the document names no endpoint lights can use', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ authorization_endpoint: `${ISSUER}/authorize` })),
    );
    await expect(discoverEndpoints(ISSUER)).rejects.toThrow(/token_endpoint/);
  });
});

describe('exchangeCode', () => {
  it('trades the code, the verifier, and the client for an id_token', async () => {
    let sentBody = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        sentBody = String(init.body);
        return json({ id_token: 'the-token' });
      }),
    );
    expect(await exchangeCode(ENDPOINTS, CLIENT, 'code-1', 'verifier-1')).toBe('the-token');
    const sent = new URLSearchParams(sentBody);
    expect(sent.get('grant_type')).toBe('authorization_code');
    expect(sent.get('code')).toBe('code-1');
    expect(sent.get('code_verifier')).toBe('verifier-1');
    expect(sent.get('client_id')).toBe(CLIENT_ID);
    expect(sent.get('redirect_uri')).toBe(CLIENT.redirectUri);
    expect(sent.has('client_secret')).toBe(false);
  });

  it('names the secret when the client has one', async () => {
    let sentBody = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        sentBody = String(init.body);
        return json({ id_token: 'the-token' });
      }),
    );
    await exchangeCode(ENDPOINTS, { ...CLIENT, clientSecret: 'shh' }, 'code-1', 'verifier-1');
    expect(new URLSearchParams(sentBody).get('client_secret')).toBe('shh');
  });

  it('stops when the endpoint refuses, or answers no id_token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'invalid_grant' }, 400)));
    await expect(exchangeCode(ENDPOINTS, CLIENT, 'code-1', 'verifier-1')).rejects.toThrow(
      /answered 400/,
    );
    vi.stubGlobal('fetch', vi.fn(async () => json({ access_token: 'only' })));
    await expect(exchangeCode(ENDPOINTS, CLIENT, 'code-1', 'verifier-1')).rejects.toThrow(
      /no id_token/,
    );
  });
});

describe('verifyIdToken', () => {
  const expect_ = { issuer: ISSUER, clientId: CLIENT_ID, nonce: 'nonce-1' };

  it('reads the identity off a token that fully checks out', async () => {
    stubKeysAndToken();
    expect(await verifyIdToken(idToken(freshClaims()), ENDPOINTS.jwksUri, expect_)).toEqual({
      sub: 'user-1',
      email: 'someone@example.test',
      name: undefined,
    });
  });

  it('refuses a signature that does not verify', async () => {
    stubKeysAndToken();
    const [header, payload, signature] = idToken(freshClaims()).split('.');
    // Tamper with the signature's first character — every bit of it counts,
    // unlike the trailing ones base64 leaves slack in.
    const tampered = `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
    await expect(verifyIdToken(tampered, ENDPOINTS.jwksUri, expect_)).rejects.toThrow(
      /signature does not verify/,
    );
  });

  it('refuses a token from another provider, client, or sign-in', async () => {
    stubKeysAndToken({ iss: 'https://other.test' });
    await expect(verifyIdToken(idToken(freshClaims({ iss: 'https://other.test' })), ENDPOINTS.jwksUri, expect_)).rejects.toThrow(
      /is from/,
    );
    stubKeysAndToken({ aud: 'another-client' });
    await expect(verifyIdToken(idToken(freshClaims({ aud: 'another-client' })), ENDPOINTS.jwksUri, expect_)).rejects.toThrow(
      /another client/,
    );
    stubKeysAndToken();
    await expect(verifyIdToken(idToken(freshClaims({ nonce: 'not-this-one' })), ENDPOINTS.jwksUri, expect_)).rejects.toThrow(
      /nonce/,
    );
  });

  it('tolerates the issuer differing only by a trailing slash', async () => {
    stubKeysAndToken({ iss: `${ISSUER}/` });
    expect(
      await verifyIdToken(idToken(freshClaims({ iss: `${ISSUER}/` })), ENDPOINTS.jwksUri, expect_),
    ).toMatchObject({ sub: 'user-1' });
  });

  it('refuses an expired token, but one seconds past expiry still reads', async () => {
    const past = Math.floor((Date.now() - 3600_000) / 1000);
    stubKeysAndToken({ exp: past });
    await expect(verifyIdToken(idToken(freshClaims({ exp: past })), ENDPOINTS.jwksUri, expect_)).rejects.toThrow(
      /expired/,
    );
    stubKeysAndToken({ exp: Math.floor((Date.now() - 10_000) / 1000) });
    expect(
      await verifyIdToken(
        idToken(freshClaims({ exp: Math.floor((Date.now() - 10_000) / 1000) })),
        ENDPOINTS.jwksUri,
        expect_,
      ),
    ).toMatchObject({ sub: 'user-1' });
  });

  it('refuses an algorithm lights does not verify', async () => {
    stubKeysAndToken();
    const signingInput = `${encode({ alg: 'none', kid: 'test-key' })}.${encode(freshClaims())}`;
    await expect(
      verifyIdToken(`${signingInput}.`, ENDPOINTS.jwksUri, expect_),
    ).rejects.toThrow(/RS256 and ES256/);
  });

  it('refuses a key the provider does not hold', async () => {
    stubKeysAndToken();
    const signingInput = `${encode({ alg: 'RS256', kid: 'other-key' })}.${encode(freshClaims())}`;
    const signature = createSign('RSA-SHA256')
      .update(signingInput)
      .sign(privateKey)
      .toString('base64url');
    await expect(
      verifyIdToken(`${signingInput}.${signature}`, ENDPOINTS.jwksUri, expect_),
    ).rejects.toThrow(/no key named "other-key"/);
  });
});