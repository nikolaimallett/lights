// Source config: a plain file is the source of truth (design.md §Configuration).
// lights reads a deliberate TOML subset — [[source]] tables of strings, numbers
// and string arrays — and stops plainly when the file or the environment is
// misconfigured, rather than limping on with a half-lit estate.

import { readFileSync } from 'node:fs';
import type { Source, SourceType } from '../shared/model';

export type TomlValue = string | number | boolean | string[];

/** One parsed row: its line in the file, and the keys set on it. */
export interface TomlRow {
  line: number;
  values: Record<string, TomlValue>;
}

// The keys a source may set, and the types lights speaks (design.md §Ingestion).
// `synthetic` is deliberately absent: the generator lives outside the config.
const SOURCE_KEYS = ['id', 'type', 'url', 'credentials', 'interval', 'queries'] as const;
const SOURCE_TYPES = ['uptime-kuma', 'prometheus', 'beszel'] as const;
const SLUG = /^[a-z0-9][a-z0-9_-]*$/;

/** Parse the lights TOML subset: [[name]] table headers with key = value rows
 *  beneath them. Deliberately shallow — no nested tables, no dotted keys, no
 *  multi-line values. Every error names its line. */
export function parseTomlSubset(text: string): Map<string, TomlRow[]> {
  const tables = new Map<string, TomlRow[]>();
  let current: TomlRow | undefined;

  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = index + 1;
    const stripped = stripComment(lines[index]).trim();
    if (stripped === '') continue;

    if (stripped.startsWith('[[')) {
      const header = stripped.match(/^\[\[([a-z0-9_-]+)\]\]$/);
      if (!header) throw new Error(`line ${line}: cannot read table header "${stripped}"`);
      const rows = tables.get(header[1]) ?? [];
      tables.set(header[1], rows);
      current = { line, values: {} };
      rows.push(current);
      continue;
    }

    const assignment = stripped.match(/^([a-z0-9_-]+)\s*=\s*(.*)$/);
    if (!assignment) throw new Error(`line ${line}: cannot read "${stripped}"`);
    const key = assignment[1];
    if (!current) throw new Error(`line ${line}: "${key}" sits outside a [[source]] table`);
    const raw = assignment[2].trim();
    if (raw === '') throw new Error(`line ${line}: "${key}" has no value`);
    if (key in current.values) throw new Error(`line ${line}: "${key}" is set twice`);
    current.values[key] = parseValue(raw, line);
  }

  return tables;
}

/** Cut a trailing comment: a # outside a quoted string. */
function stripComment(line: string): string {
  let quote: string | undefined;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote !== undefined) {
      if (quote === '"' && ch === '\\') i++; // an escaped character is not a quote
      else if (ch === quote) quote = undefined;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseValue(raw: string, line: number): TomlValue {
  if (raw[0] === '"' || raw[0] === "'") return parseString(raw, line);
  if (raw[0] === '[') return parseArray(raw, line);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^[-+]?\d+$/.test(raw)) return Number(raw);
  if (/^[-+]?\d*\.\d+$/.test(raw)) return Number(raw);
  throw new Error(`line ${line}: cannot read value "${raw}"`);
}

function parseString(raw: string, line: number): string {
  const quote = raw[0];
  let out = '';
  for (let i = 1; i < raw.length; i++) {
    const ch = raw[i];
    if (quote === '"') {
      if (ch === '\\') {
        const next = raw[++i];
        if (next !== '"' && next !== '\\') {
          throw new Error(`line ${line}: unsupported escape "\\${next ?? ''}"`);
        }
        out += next;
        continue;
      }
      if (ch === '"') {
        if (i !== raw.length - 1) throw new Error(`line ${line}: text after the closing quote`);
        return out;
      }
    } else if (ch === "'") {
      if (i !== raw.length - 1) throw new Error(`line ${line}: text after the closing quote`);
      return out;
    }
    out += ch;
  }
  throw new Error(`line ${line}: unterminated string`);
}

function parseArray(raw: string, line: number): string[] {
  if (!raw.endsWith(']')) throw new Error(`line ${line}: unterminated array`);
  const inner = raw.slice(1, -1).trim();
  if (inner === '') return [];
  const items: string[] = [];
  for (const part of inner.split(',')) {
    const item = part.trim();
    if (item === '') throw new Error(`line ${line}: empty item in array`);
    if (item[0] !== '"' && item[0] !== "'") {
      throw new Error(`line ${line}: arrays hold strings only`);
    }
    items.push(parseString(item, line));
  }
  return items;
}

/** The sources a config text declares, validated. `file` names the file in
 *  every error; `env` is the environment credentials resolve against. */
export function sourcesFromText(
  text: string,
  file: string,
  env: NodeJS.ProcessEnv = process.env,
): Source[] {
  let tables: Map<string, TomlRow[]>;
  try {
    tables = parseTomlSubset(text);
  } catch (error) {
    throw new Error(`${file}: ${errorMessage(error)}`);
  }

  for (const name of tables.keys()) {
    if (name !== 'source') {
      throw new Error(
        `${file}: [[${name}]] is not a table lights knows — the only one is [[source]]`,
      );
    }
  }

  const rows = tables.get('source') ?? [];
  if (rows.length === 0) {
    throw new Error(`${file}: no [[source]] tables — lights has nothing to light`);
  }

  const sources: Source[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    sources.push(validateSource(row, file, ids));
  }

  // A credential that does not resolve stops the server before a single
  // light is drawn (design.md §Credentials).
  for (const source of sources) {
    if (source.credentials !== undefined) {
      try {
        resolveCredential(source.credentials, env);
      } catch (error) {
        throw new Error(`${file}: ${errorMessage(error)}`);
      }
    }
  }

  return sources;
}

function validateSource(row: TomlRow, file: string, ids: Set<string>): Source {
  const where = `${file}: line ${row.line}`;

  for (const key of Object.keys(row.values)) {
    if (!(SOURCE_KEYS as readonly string[]).includes(key)) {
      throw new Error(
        `${where}: unknown key "${key}" — a source takes ${SOURCE_KEYS.join(', ')}`,
      );
    }
  }

  const id = requireString(row, 'id', where);
  if (!SLUG.test(id)) {
    throw new Error(
      `${where}: id "${id}" must be a lowercase slug — letters, numbers, dashes, underscores`,
    );
  }
  if (ids.has(id)) throw new Error(`${where}: source "${id}" is declared twice`);
  ids.add(id);

  const type = requireString(row, 'type', where);
  if (!(SOURCE_TYPES as readonly string[]).includes(type)) {
    throw new Error(`${where}: type "${type}" is not one of ${SOURCE_TYPES.join(', ')}`);
  }

  const url = requireString(row, 'url', where);
  if (!/^https?:\/\//.test(url)) {
    throw new Error(`${where}: url "${url}" must begin with http:// or https://`);
  }

  const source: Source = { id, type: type as SourceType, url };

  if ('credentials' in row.values) {
    const credentials = requireString(row, 'credentials', where);
    if (!SLUG.test(credentials)) {
      throw new Error(
        `${where}: credentials "${credentials}" must be a lowercase slug — it names a ${credentialEnvName(
          credentials,
        )} environment variable`,
      );
    }
    source.credentials = credentials;
  }

  if ('interval' in row.values) {
    const interval = row.values.interval;
    if (typeof interval !== 'number' || !Number.isInteger(interval) || interval <= 0) {
      throw new Error(`${where}: interval must be a whole number of milliseconds above zero`);
    }
    source.interval = interval;
  }

  if ('queries' in row.values) {
    if (type !== 'prometheus') {
      throw new Error(`${where}: queries belong on a prometheus source only`);
    }
    const queries = row.values.queries;
    if (!Array.isArray(queries) || queries.some((query) => typeof query !== 'string')) {
      throw new Error(`${where}: queries must be a list of strings`);
    }
    if (queries.length === 0 || queries.some((query) => query.trim() === '')) {
      throw new Error(`${where}: a prometheus source needs at least one, non-empty query`);
    }
    source.queries = queries;
  } else if (type === 'prometheus') {
    throw new Error(`${where}: a prometheus source needs at least one, non-empty query`);
  }

  return source;
}

function requireString(row: TomlRow, key: string, where: string): string {
  const value = row.values[key];
  if (value === undefined) throw new Error(`${where}: ${key} is missing`);
  if (typeof value !== 'string') throw new Error(`${where}: ${key} must be a string`);
  return value;
}

/** The environment variable a credential reference names (design.md §Credentials). */
export function credentialEnvName(reference: string): string {
  return `LIGHTS_${reference.toUpperCase().replace(/-/g, '_')}_TOKEN`;
}

/** Resolve a credential reference against the environment; stops plainly when
 *  it is not set. */
export function resolveCredential(
  reference: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const name = credentialEnvName(reference);
  const value = env[name];
  if (value === undefined || value === '') {
    throw new Error(`credential "${reference}" is not set — export ${name}`);
  }
  return value;
}

/** Read and validate the config at `path`. */
export function loadSources(path: string, env: NodeJS.ProcessEnv = process.env): Source[] {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`${path}: cannot be read`);
  }
  return sourcesFromText(text, path, env);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}