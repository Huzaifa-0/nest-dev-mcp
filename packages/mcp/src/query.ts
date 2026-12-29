import { fileURLToPath } from 'node:url';
import { loadConfig } from '@nest-dev-mcp/core';
import { runChild } from './child.js';
import { lookupEnv } from './env.js';
import type { Query, QueryJob, QueryResult } from './query-worker.js';
import { isSecretField, redact } from './redact.js';

const SCRIPT = fileURLToPath(new URL('./query-worker.js', import.meta.url));
// Longer than the 5 seconds a query gets, to leave time for connecting.
const TIMEOUT_MS = 10_000;
const MAX_ROWS = 100;
const MAX_VALUE = 500;
const MAX_TOTAL = 50_000;

const KINDS: Record<string, QueryJob['kind']> = {
  'postgres:': 'postgres',
  'postgresql:': 'postgres',
  'mysql:': 'mysql',
  'mariadb:': 'mysql',
  'mongodb:': 'mongodb',
  'mongodb+srv:': 'mongodb',
  'file:': 'sqlite',
  'sqlite:': 'sqlite',
};

const LOCAL = /^(localhost|127(\.\d+){3}|\[?::1\]?)$/i;

/** Every host the URL can lead to, including PostgreSQL's `?host=` override. */
export function urlHosts(url: string): string[] {
  const authority = /^[\w+]+:\/\/([^/?]*)/.exec(url)?.[1] ?? '';
  const hosts = authority
    .slice(authority.lastIndexOf('@') + 1)
    .split(',')
    .map((host) => host.replace(/:\d*$/, ''));
  const override = new URLSearchParams(url.split('?')[1] ?? '').getAll('host');
  return [...hosts, ...override].filter(Boolean);
}

// Statements that only read. The database enforces this as well, but its read-only mode
// still allows a few with side effects, such as PostgreSQL's COPY ... TO PROGRAM.
const READS = /^(select|with|values|table|show|explain|describe|desc|pragma)$/i;
const LEADING = /^(?:\s|\(|--[^\n]*(?:\n|$)|\/\*[^]*?\*\/)*(\w+)/;

function checkSql(kind: QueryJob['kind'], sql: string): void {
  if (!READS.test(LEADING.exec(sql)?.[1] ?? '')) {
    throw new Error(
      'Only statements that read are allowed: SELECT, WITH, SHOW, EXPLAIN and similar.',
    );
  }
  // MySQL can write files from a SELECT, and runs the content of /*! ... */ comments.
  if (kind === 'mysql' && /\/\*M?!|\b(outfile|dumpfile)\b/i.test(sql)) {
    throw new Error('OUTFILE, DUMPFILE and /*! */ comments are not allowed.');
  }
}

const FORBIDDEN = ['$out', '$merge', '$where', '$function', '$accumulator'];

function checkMongo(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  for (const [key, item] of Object.entries(value)) {
    if (FORBIDDEN.includes(key)) throw new Error(`${key} is not allowed: it writes or runs code.`);
    checkMongo(item);
  }
}

/** Hides secrets and shortens long values, at any depth. */
function clean(value: unknown, name = ''): unknown {
  if (value === null || value === undefined) return value;
  if (isSecretField(name)) return '[redacted]';
  if (Array.isArray(value)) return value.map((item) => clean(item));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item, key)]));
  }
  if (typeof value !== 'string') return value;
  const text = redact(value);
  return text.length > MAX_VALUE
    ? `${text.slice(0, MAX_VALUE)}... (${text.length} characters)`
    : text;
}

/** Connects with the configured URL. Throws with the reason when queries would not work. */
export async function checkDatabase(root: string): Promise<void> {
  const url = lookupEnv(root, loadConfig(root)?.mcp?.database?.urlEnv ?? '') ?? '';
  const isMongo = url.startsWith('mongodb');
  await databaseQuery(root, isMongo ? { collection: 'nest_dev_mcp_check' } : { sql: 'SELECT 1' });
}

export type Connection = Pick<QueryJob, 'kind' | 'url' | 'allowRemote'>;

/** The configured database, once it passes every check on where and when it may be read. */
export function findConnection(root: string): Connection {
  // Read again on every call, so turning it off works at once.
  const settings = loadConfig(root)?.mcp?.database;
  if (!settings)
    throw new Error('Reading the database is off. Set mcp.database in nest-dev-mcp.json.');
  if (lookupEnv(root, 'NODE_ENV') === 'production') {
    throw new Error('Refused, because NODE_ENV is "production".');
  }
  const { urlEnv, allowRemote = false } = settings;
  const url = lookupEnv(root, urlEnv);
  if (!url) throw new Error(`${urlEnv} is not set in the environment or in .env.`);
  const kind = KINDS[/^[\w+]+:/.exec(url)?.[0].toLowerCase() ?? ''];
  if (!kind) {
    const known = Object.keys(KINDS).join(', ');
    throw new Error(
      `${urlEnv} is not a supported database URL. It must start with one of: ${known}`,
    );
  }
  if (kind !== 'sqlite' && !allowRemote) {
    const remote = urlHosts(url).find((host) => !LOCAL.test(host));
    if (remote || url.startsWith('mongodb+srv:')) {
      throw new Error(
        `Refused, because ${remote} is not this computer. ` +
          'If it is a development database, the user can set mcp.database.allowRemote to true.',
      );
    }
  }
  return { kind, url, allowRemote };
}

/** Runs a query that was already checked. */
export async function runQuery(
  root: string,
  connection: Connection,
  query: Query,
  maxRows: number,
): Promise<unknown[]> {
  const result = await runChild<QueryResult>(SCRIPT, {
    cwd: root,
    message: { ...connection, query, maxRows } satisfies QueryJob,
    timeoutMs: TIMEOUT_MS,
    task: 'The query',
  });
  if ('error' in result) throw new Error(result.error);
  return result.rows;
}

export async function databaseQuery(root: string, query: Query) {
  const connection = findConnection(root);
  const { kind } = connection;
  if (kind === 'mongodb') {
    if (!query.collection) throw new Error('This is MongoDB: pass "collection", not "sql".');
    if (query.filter && query.pipeline) throw new Error('Pass "filter" or "pipeline", not both.');
    checkMongo([query.filter, query.pipeline]);
  } else {
    if (!query.sql) throw new Error(`This is ${kind}: pass "sql".`);
    checkSql(kind, query.sql);
  }

  const all = await runQuery(root, connection, query, MAX_ROWS + 1);
  const rows: unknown[] = [];
  let size = 0;
  for (const row of all.slice(0, MAX_ROWS)) {
    const cleaned = clean(row);
    size += JSON.stringify(cleaned).length;
    if (size > MAX_TOTAL && rows.length > 0) break;
    rows.push(cleaned);
  }
  const truncated = rows.length < all.length;
  return {
    rows,
    ...(truncated && { note: `Only the first ${rows.length} rows are shown. Narrow the query.` }),
  };
}
