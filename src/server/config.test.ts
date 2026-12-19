import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  credentialEnvName,
  loadSources,
  parseTomlSubset,
  resolveCredential,
  sourcesFromText,
} from './config';

describe('parseTomlSubset', () => {
  it('reads a plain source list', () => {
    const tables = parseTomlSubset(
      [
        '[[source]]',
        'id = "kuma"',
        "type = 'uptime-kuma'",
        'url = "http://kuma.lan:3001"',
        'credentials = "kuma"',
        'interval = 30000',
        'queries = ["up", "node_load1"]',
        'flag = true',
      ].join('\n'),
    );
    const rows = tables.get('source');
    expect(rows).toHaveLength(1);
    expect(rows?.[0].values).toEqual({
      id: 'kuma',
      type: 'uptime-kuma',
      url: 'http://kuma.lan:3001',
      credentials: 'kuma',
      interval: 30000,
      queries: ['up', 'node_load1'],
      flag: true,
    });
  });

  it('reads several tables in order', () => {
    const tables = parseTomlSubset('[[source]]\nid = "a"\n\n[[source]]\nid = "b"\n');
    expect(tables.get('source')?.map((row) => row.values.id)).toEqual(['a', 'b']);
  });

  it('ignores comments and blank lines, and keeps # inside a string', () => {
    const tables = parseTomlSubset(
      ['# a comment', '', '[[source]]  # trailing', 'id = "kuma" # after a value', 'url = "http://x.lan/#no"'].join(
        '\n',
      ),
    );
    expect(tables.get('source')?.[0].values).toEqual({ id: 'kuma', url: 'http://x.lan/#no' });
  });

  it('reads escapes in a double-quoted string', () => {
    const tables = parseTomlSubset('[[source]]\nid = "say \\"hi\\""\npath = "a\\\\b"\n');
    expect(tables.get('source')?.[0].values).toEqual({ id: 'say "hi"', path: 'a\\b' });
  });

  it('names the line of what it cannot read', () => {
    expect(() => parseTomlSubset('[[source]]\nid = "a"\nid = "b"')).toThrow(
      'line 3: "id" is set twice',
    );
    expect(() => parseTomlSubset('id = "a"')).toThrow(
      'line 1: "id" sits outside a [[source]] table',
    );
    expect(() => parseTomlSubset('[[source]]\nid = "unterminated')).toThrow(
      'line 2: unterminated string',
    );
    expect(() => parseTomlSubset('[[source]]\nqueries = ["a"')).toThrow(
      'line 2: unterminated array',
    );
    expect(() => parseTomlSubset('[[source]]\nqueries = ["a",, "b"]')).toThrow(
      'line 2: empty item in array',
    );
    expect(() => parseTomlSubset('[[source]]\nid = "a" tail')).toThrow(
      'line 2: text after the closing quote',
    );
    expect(() => parseTomlSubset('[[source]]\nid = "a\\nb"')).toThrow('unsupported escape');
    expect(() => parseTomlSubset('[[source]]\nid =')).toThrow('line 2: "id" has no value');
    expect(() => parseTomlSubset('[[source]]\nid = @')).toThrow('line 2: cannot read value "@"');
    expect(() => parseTomlSubset('[[Source]]')).toThrow(
      'line 1: cannot read table header "[[Source]]"',
    );
  });
});

describe('sourcesFromText', () => {
  const CONFIG = [
    '[[source]]',
    'id = "kuma"',
    'type = "uptime-kuma"',
    'url = "http://kuma.lan:3001"',
    'credentials = "kuma"',
    '',
    '[[source]]',
    'id = "prom"',
    'type = "prometheus"',
    'url = "http://prom.lan:9090"',
    'interval = 30000',
    'queries = ["up"]',
    '',
    '[[source]]',
    'id = "beszel"',
    'type = "beszel"',
    'url = "http://beszel.lan:8090"',
    'credentials = "beszel"',
  ].join('\n');
  const ENV = { LIGHTS_KUMA_TOKEN: 'jwt', LIGHTS_BESZEL_TOKEN: 'pb-token' };

  it('loads the three real source types', () => {
    expect(sourcesFromText(CONFIG, 'lights.toml', ENV)).toEqual([
      {
        id: 'kuma',
        type: 'uptime-kuma',
        url: 'http://kuma.lan:3001',
        credentials: 'kuma',
      },
      {
        id: 'prom',
        type: 'prometheus',
        url: 'http://prom.lan:9090',
        interval: 30000,
        queries: ['up'],
      },
      {
        id: 'beszel',
        type: 'beszel',
        url: 'http://beszel.lan:8090',
        credentials: 'beszel',
      },
    ]);
  });

  it('refuses a table lights does not know', () => {
    expect(() => sourcesFromText('[[server]]\nport = 3000', 'lights.toml', ENV)).toThrow(
      '[[server]] is not a table lights knows',
    );
  });

  it('refuses a config with no sources', () => {
    expect(() => sourcesFromText('# nothing here', 'lights.toml', ENV)).toThrow(
      'no [[source]] tables',
    );
  });

  it('refuses an unknown key on a source', () => {
    expect(() =>
      sourcesFromText('[[source]]\nid = "a"\ntype = "beszel"\nurl = "http://a"\ntoken = "x"', 'lights.toml', ENV),
    ).toThrow('unknown key "token"');
  });

  it('refuses a missing or malformed id', () => {
    expect(() =>
      sourcesFromText('[[source]]\ntype = "beszel"\nurl = "http://a"', 'lights.toml', ENV),
    ).toThrow('id is missing');
    expect(() =>
      sourcesFromText('[[source]]\nid = "My Kuma"\ntype = "beszel"\nurl = "http://a"', 'lights.toml', ENV),
    ).toThrow('must be a lowercase slug');
  });

  it('refuses a duplicate source id', () => {
    expect(() =>
      sourcesFromText(
        '[[source]]\nid = "a"\ntype = "beszel"\nurl = "http://a"\n\n[[source]]\nid = "a"\ntype = "beszel"\nurl = "http://b"',
        'lights.toml',
        ENV,
      ),
    ).toThrow('source "a" is declared twice');
  });

  it('refuses a type lights does not speak — synthetic lives outside the config', () => {
    expect(() =>
      sourcesFromText('[[source]]\nid = "a"\ntype = "synthetic"', 'lights.toml', ENV),
    ).toThrow('not one of uptime-kuma, prometheus, beszel');
  });

  it('refuses a url that is not http(s)', () => {
    expect(() =>
      sourcesFromText('[[source]]\nid = "a"\ntype = "beszel"\nurl = "kuma.lan"', 'lights.toml', ENV),
    ).toThrow('must begin with http:// or https://');
  });

  it('refuses queries on a non-prometheus source', () => {
    expect(() =>
      sourcesFromText(
        '[[source]]\nid = "a"\ntype = "beszel"\nurl = "http://a"\nqueries = ["up"]',
        'lights.toml',
        ENV,
      ),
    ).toThrow('queries belong on a prometheus source only');
  });

  it('refuses a prometheus source without a query', () => {
    expect(() =>
      sourcesFromText('[[source]]\nid = "p"\ntype = "prometheus"\nurl = "http://p"', 'lights.toml', ENV),
    ).toThrow('needs at least one, non-empty query');
    expect(() =>
      sourcesFromText('[[source]]\nid = "p"\ntype = "prometheus"\nurl = "http://p"\nqueries = []', 'lights.toml', ENV),
    ).toThrow('needs at least one, non-empty query');
  });

  it('refuses an interval that is not a positive whole number', () => {
    for (const interval of ['0', '-1', '30.5']) {
      expect(() =>
        sourcesFromText(
          `[[source]]\nid = "p"\ntype = "prometheus"\nurl = "http://p"\nqueries = ["up"]\ninterval = ${interval}`,
          'lights.toml',
          ENV,
        ),
      ).toThrow('interval must be a whole number of milliseconds above zero');
    }
  });

  it('refuses credentials that are not a slug', () => {
    expect(() =>
      sourcesFromText(
        '[[source]]\nid = "a"\ntype = "beszel"\nurl = "http://a"\ncredentials = "My Kuma"',
        'lights.toml',
        ENV,
      ),
    ).toThrow('must be a lowercase slug');
  });
});

describe('credentials', () => {
  it('names the environment variable a reference resolves to', () => {
    expect(credentialEnvName('kuma')).toBe('LIGHTS_KUMA_TOKEN');
    expect(credentialEnvName('my-kuma')).toBe('LIGHTS_MY_KUMA_TOKEN');
  });

  it('stops plainly when a credential is not set', () => {
    expect(() =>
      sourcesFromText(
        '[[source]]\nid = "kuma"\ntype = "uptime-kuma"\nurl = "http://k"\ncredentials = "kuma"',
        'lights.toml',
        {},
      ),
    ).toThrow('credential "kuma" is not set — export LIGHTS_KUMA_TOKEN');
    expect(() => resolveCredential('kuma', {})).toThrow(
      'credential "kuma" is not set — export LIGHTS_KUMA_TOKEN',
    );
    // An empty value counts as not set.
    expect(() => resolveCredential('kuma', { LIGHTS_KUMA_TOKEN: '' })).toThrow(
      'credential "kuma" is not set',
    );
  });

  it('resolves a credential that is set', () => {
    expect(resolveCredential('kuma', { LIGHTS_KUMA_TOKEN: 'jwt' })).toBe('jwt');
  });
});

describe('loadSources', () => {
  it('reads the file it is pointed at', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lights-'));
    const path = join(dir, 'lights.toml');
    writeFileSync(
      path,
      '[[source]]\nid = "prom"\ntype = "prometheus"\nurl = "http://p"\nqueries = ["up"]\n',
    );
    expect(loadSources(path)).toEqual([
      { id: 'prom', type: 'prometheus', url: 'http://p', queries: ['up'] },
    ]);
  });

  it('names a file it cannot read', () => {
    expect(() => loadSources('/no/such/lights.toml')).toThrow('cannot be read');
  });
});