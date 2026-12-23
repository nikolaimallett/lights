// OIDC, hand-rolled: discovery, authorization code + PKCE, and id_token
// verification — all with node:crypto and fetch, no dependencies
// (design.md §Auth). lights is the relying party; the provider vouches.

import {
  createHash,
  createPublicKey,
  createVerify,
  randomBytes,
} from 'node:crypto';

/** The endpoints lights needs from a provider's discovery document. */
export interface OidcEndpoints {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
}

/** The client half of the configuration: who lights is, and where the
 *  provider sends it back. */
export interface OidcClient {
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
}

/** What an id_token must say to be believed. */
export interface IdTokenExpectation {
  issuer: string;
  clientId: string;
  nonce: string;
}

/** A key as the provider's JWKS lists it: lights reads kty and kid off it,
 *  and hands the whole thing to node:crypto, which reads the rest. */
interface Jwk {
  kty?: string;
  kid?: string;
}

/** The identity lights reads off a verified id_token. */
export interface IdTokenClaims {
  sub?: string;
  email?: string;
  name?: string;
}

/** A random URL-safe token — the state, the nonce, the session key. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** A PKCE pair (RFC 7636): the verifier stays with lights, the challenge
 *  goes to the provider. */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomToken();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

/** Read a provider's discovery document and pull out the endpoints lights
 *  needs. A provider that cannot be read stops the server plainly, the same
 *  habit as a missing credential. */
export async function discoverEndpoints(issuer: string): Promise<OidcEndpoints> {
  const base = issuer.replace(/\/+$/, '');
  const url = `${base}/.well-known/openid-configuration`;
  const doc = await getJson(url);
  return {
    authorizationEndpoint: requireUrl(doc, 'authorization_endpoint', url),
    tokenEndpoint: requireUrl(doc, 'token_endpoint', url),
    jwksUri: requireUrl(doc, 'jwks_uri', url),
  };
}

/** Where lights sends the browser to sign in. */
export function authorizationUrl(
  endpoints: OidcEndpoints,
  client: OidcClient,
  params: { state: string; nonce: string; challenge: string },
): string {
  const url = new URL(endpoints.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', client.clientId);
  url.searchParams.set('redirect_uri', client.redirectUri);
  url.searchParams.set('scope', 'openid');
  url.searchParams.set('state', params.state);
  url.searchParams.set('nonce', params.nonce);
  url.searchParams.set('code_challenge', params.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

/** Trade an authorization code for an id_token. */
export async function exchangeCode(
  endpoints: OidcEndpoints,
  client: OidcClient,
  code: string,
  verifier: string,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: client.redirectUri,
    client_id: client.clientId,
    code_verifier: verifier,
  });
  if (client.clientSecret !== undefined) body.set('client_secret', client.clientSecret);
  const response = await fetch(endpoints.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
  if (!response.ok) {
    throw new Error(`the token endpoint answered ${response.status} — ${await describe(response)}`);
  }
  const token = (await response.json()) as { id_token?: unknown };
  if (typeof token.id_token !== 'string') {
    throw new Error('the token endpoint answered no id_token');
  }
  return token.id_token;
}

/** Verify an id_token against the provider's keys and claims, and read the
 *  identity off it. Anything less than a full yes is a plain error. */
export async function verifyIdToken(
  idToken: string,
  jwksUri: string,
  expect: IdTokenExpectation,
): Promise<IdTokenClaims> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('the id_token is not a JWT');
  const [headerPart, payloadPart, signaturePart] = parts;
  const header = decodePart(headerPart, 'header');
  const claims = decodePart(payloadPart, 'claims');

  const alg = header.alg;
  if (alg !== 'RS256' && alg !== 'ES256') {
    throw new Error(
      `the id_token is signed with "${String(alg)}" — lights verifies RS256 and ES256`,
    );
  }
  const kid = typeof header.kid === 'string' ? header.kid : undefined;
  const jwk = await findKey(jwksUri, kid, alg === 'RS256' ? 'RSA' : 'EC');
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  const verify = createVerify(alg === 'RS256' ? 'RSA-SHA256' : 'sha256');
  verify.update(`${headerPart}.${payloadPart}`);
  if (!verify.verify(key, Buffer.from(signaturePart, 'base64url'))) {
    throw new Error('the id_token signature does not verify');
  }

  // The claims: this provider, this client, this sign-in, not yet stale.
  if (!sameIssuer(claims.iss, expect.issuer)) {
    throw new Error(`the id_token is from "${String(claims.iss)}", not "${expect.issuer}"`);
  }
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(expect.clientId)) {
    throw new Error('the id_token is meant for another client');
  }
  // A small leeway: provider clocks drift, and a token seconds past its
  // expiry is still this browser's token.
  if (typeof claims.exp !== 'number' || Date.now() - claims.exp * 1000 > 30_000) {
    throw new Error('the id_token is expired');
  }
  if (claims.nonce !== expect.nonce) {
    throw new Error('the id_token nonce does not match this sign-in');
  }

  return {
    sub: typeof claims.sub === 'string' ? claims.sub : undefined,
    email: typeof claims.email === 'string' ? claims.email : undefined,
    name: typeof claims.name === 'string' ? claims.name : undefined,
  };
}

/** Find the provider's signing key in its JWKS — by kid when the header
 *  names one, and only when exactly one key could serve. */
async function findKey(jwksUri: string, kid: string | undefined, kty: string): Promise<Jwk> {
  const doc = await getJson(jwksUri);
  const keys = doc.keys;
  if (!Array.isArray(keys)) throw new Error(`${jwksUri} lists no keys`);
  const usable = keys.filter(
    (entry): entry is Jwk =>
      typeof entry === 'object' && entry !== null && (entry as Jwk).kty === kty,
  );
  if (kid !== undefined) {
    const match = usable.find((jwk) => jwk.kid === kid);
    if (match === undefined) throw new Error(`${jwksUri} holds no key named "${kid}"`);
    return match;
  }
  if (usable.length !== 1) {
    throw new Error('the id_token names no key and the provider lists several');
  }
  return usable[0];
}

/** Fetch a URL and read its JSON; every failure names the URL. */
async function getJson(url: string): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`cannot reach ${url} — ${errorMessage(error)}`);
  }
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`${url} answered nothing lights can read`);
  }
}

function requireUrl(doc: Record<string, unknown>, key: string, url: string): string {
  const value = doc[key];
  if (typeof value !== 'string' || !/^https?:\/\//.test(value)) {
    throw new Error(`${url} names no "${key}" lights can use`);
  }
  return value;
}

function decodePart(part: string, what: string): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error(`the id_token ${what} cannot be read`);
  }
}

/** Issuers differ by a trailing slash more often than by anything else. */
function sameIssuer(claim: unknown, expected: string): boolean {
  return (
    typeof claim === 'string' &&
    claim.replace(/\/+$/, '') === expected.replace(/\/+$/, '')
  );
}

/** A short description of a failed response, for error messages. */
async function describe(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    return text === '' ? 'no detail' : text.slice(0, 200);
  } catch {
    return 'no detail';
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}