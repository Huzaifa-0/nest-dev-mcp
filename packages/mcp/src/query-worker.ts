/**
 * Runs in a child process, so a stuck driver can be stopped.
 * Receives one query, runs it with the project's own database driver and sends the rows back.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

export interface Query {
  sql?: string | undefined;
  collection?: string | undefined;
  filter?: Record<string, unknown> | undefined;
  pipeline?: Record<string, unknown>[] | undefined;
  /** MongoDB only: list the collections instead of reading one. */
  describe?: boolean;
}
export interface QueryJob {
  kind: 'postgres' | 'mysql' | 'sqlite' | 'mongodb';
  url: string;
  query: Query;
  maxRows: number;
  allowRemote: boolean;
}
export type QueryResult = { rows: unknown[] } | { error: string };

const TIMEOUT_MS = 5000;
const root = process.cwd();

/** Loads a driver from the project, directly or through a package that depends on it. */
function loadDriver(name: string, ...parents: string[]) {
  const require = createRequire(join(root, 'package.json'));
  for (const parent of ['', ...parents]) {
    try {
      const from = parent ? createRequire(require.resolve(parent)) : require;
      from.resolve(name);
      return from(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  return undefined;
}

function missing(name: string): never {
  throw new Error(`The "${name}" package is not installed in this project.`);
}

/** Read field by field: drivers let URL parameters override the host that was checked. */
function readUrl(text: string, port: number) {
  const url = new URL(text);
  const sslMode = url.searchParams.get('sslmode') ?? url.searchParams.get('ssl-mode');
  return {
    config: {
      host: url.searchParams.get('host') ?? (url.hostname.replace(/^\[|\]$/g, '') || 'localhost'),
      port: Number(url.port) || port,
      user: decodeURIComponent(url.username) || undefined,
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)) || undefined,
      ...(sslMode &&
        !/^disable/i.test(sslMode) && {
          ssl: { rejectUnauthorized: !/^(no-verify|prefer)/i.test(sslMode) },
        }),
    },
    schema: url.searchParams.get('schema'),
  };
}

async function postgres({ url, query, maxRows }: QueryJob): Promise<unknown[]> {
  const pg = loadDriver('pg', '@prisma/adapter-pg') ?? missing('pg');
  const { config, schema } = readUrl(url, 5432);
  const client = new pg.Client({ ...config, application_name: 'nest-dev-mcp' });
  await client.connect();
  await client.query('BEGIN READ ONLY');
  await client.query(`SET LOCAL statement_timeout = ${TIMEOUT_MS}`);
  // The first SELECT takes the snapshot. After it, the transaction can no longer be made writable.
  await client.query(
    "SELECT set_config('search_path', coalesce($1, current_setting('search_path')), true)",
    [schema && `"${schema.replaceAll('"', '""')}"`],
  );
  // The extended protocol accepts a single statement, so nothing can follow a COMMIT.
  const run = (text: string) => client.query({ text, queryMode: 'extended' });
  const sql = query.sql!;
  if (/^[\s(]*(select|with|values|table)\b/i.test(sql)) {
    // A cursor avoids fetching every row of a large table.
    await run(`DECLARE nest_dev_mcp NO SCROLL CURSOR FOR ${sql}`);
    return (await run(`FETCH ${maxRows} FROM nest_dev_mcp`)).rows;
  }
  return (await run(sql)).rows;
}

async function mysql({ url, query, maxRows }: QueryJob): Promise<unknown[]> {
  const mysql2 = loadDriver('mysql2') ?? missing('mysql2');
  const { config } = readUrl(url, 3306);
  const connection = mysql2.createConnection({
    ...config,
    multipleStatements: false,
    supportBigNumbers: true,
  });
  const run = (sql: string) =>
    new Promise<void>((done, fail) =>
      connection.query(sql, (error: Error | null) => (error ? fail(error) : done())),
    );
  // MySQL and MariaDB name the time limit differently. The process limit applies anyway.
  await run(`SET SESSION max_execution_time = ${TIMEOUT_MS}`).catch(() =>
    run(`SET SESSION max_statement_time = ${TIMEOUT_MS / 1000}`),
  );
  await run('START TRANSACTION READ ONLY');
  const rows: unknown[] = [];
  for await (const row of connection.query(query.sql).stream()) {
    rows.push(row);
    if (rows.length === maxRows) break;
  }
  return rows;
}

function sqlitePath(url: string): string {
  const path = decodeURIComponent(url.replace(/^\w+:(\/\/(?=\/|\.))?/, '').replace(/\?.*$/, ''));
  // Prisma 6 and earlier resolve relative paths from the schema folder.
  const found = [resolve(root, path), resolve(root, 'prisma', path)].find((p) => existsSync(p));
  if (!found) throw new Error(`The SQLite file "${path}" does not exist.`);
  return found;
}

async function sqlite({ url, query, maxRows }: QueryJob): Promise<unknown[]> {
  const path = sqlitePath(url);
  const Better = loadDriver('better-sqlite3', '@prisma/adapter-better-sqlite3');
  if (Better) {
    const statement = new Better(path, { readonly: true, fileMustExist: true }).prepare(query.sql);
    const rows: unknown[] = [];
    for (const row of statement.iterate()) {
      rows.push(row);
      if (rows.length === maxRows) break;
    }
    return rows;
  }
  const sqlite3 = loadDriver('sqlite3') ?? missing('better-sqlite3" or "sqlite3');
  return new Promise((done, fail) => {
    const db = new sqlite3.Database(path, sqlite3.OPEN_READONLY, (error: Error | null) => {
      if (error) return fail(error);
      // ponytail: reads every row before the limit applies. The process time limit bounds it.
      db.all(query.sql, (failure: Error | null, rows: unknown[]) =>
        failure ? fail(failure) : done(rows.slice(0, maxRows)),
      );
    });
  });
}

/** Collections have no fixed columns, so the field types come from a few documents. */
async function describeCollections(db: {
  listCollections(): { toArray(): Promise<{ name: string; type?: string }[]> };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  collection(name: string): any;
}): Promise<unknown[]> {
  const found = (await db.listCollections().toArray())
    .filter(({ name }) => !name.startsWith('system.'))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const result: unknown[] = [];
  for (const { name, type } of found) {
    const collection = db.collection(name);
    const fields: Record<string, Set<string>> = {};
    for (const document of await collection
      .find({}, { maxTimeMS: TIMEOUT_MS })
      .limit(20)
      .toArray()) {
      for (const [field, value] of Object.entries(document)) {
        (fields[field] ??= new Set()).add(value === null ? 'null' : Object(value).constructor.name);
      }
    }
    const indexes = type === 'view' ? [] : await collection.indexes();
    result.push({
      name,
      ...(type === 'view' && { type }),
      fields: Object.fromEntries(
        Object.entries(fields).map(([field, types]) => [field, [...types].join(' | ')]),
      ),
      indexes: indexes.map(({ key, unique }: { key: object; unique?: boolean }) => ({
        fields: key,
        ...(unique && { unique }),
      })),
    });
  }
  return result;
}

async function mongodb(job: QueryJob): Promise<unknown[]> {
  const { url, query, maxRows, allowRemote } = job;
  const driver = loadDriver('mongodb', 'mongoose') ?? missing('mongodb');
  const { EJSON } = driver.BSON;
  // A replica set can name members on other computers, so stay on the host that was checked.
  const target = allowRemote ? url : url.replace(/^(mongodb:\/\/(?:[^/?]*@)?[^,/?]*)[^/?]*/, '$1');
  const client = new driver.MongoClient(target, {
    serverSelectionTimeoutMS: TIMEOUT_MS,
    ...(!allowRemote && { directConnection: true }),
    readPreference: 'primaryPreferred',
  });
  if (query.describe) return describeCollections(client.db());
  const collection = client.db().collection(query.collection);
  const options = { maxTimeMS: TIMEOUT_MS };
  const cursor = query.pipeline
    ? collection.aggregate([...EJSON.deserialize(query.pipeline), { $limit: maxRows }], options)
    : collection.find(EJSON.deserialize(query.filter ?? {}), options).limit(maxRows);
  return EJSON.serialize(await cursor.toArray());
}

/** Makes a value safe to send: JSON has no big integers, and binary data is only described. */
const sendable = (rows: unknown[]): unknown[] =>
  JSON.parse(
    JSON.stringify(rows, function (this: Record<string, unknown>, key, value: unknown) {
      const original = this[key]; // Before toJSON(), which turns a Buffer into a list of numbers.
      if (original instanceof Uint8Array) return `<${original.length} bytes>`;
      return typeof value === 'bigint' ? String(value) : value;
    }),
  );

const run = { postgres, mysql, sqlite, mongodb };

process.once('message', (job: QueryJob) => {
  run[job.kind](job)
    .then(
      (rows): QueryResult => ({ rows: sendable(rows) }),
      (error: unknown): QueryResult => ({
        // Refused connections arrive as an AggregateError without a message.
        error: (error as Error).message || String((error as { code?: string }).code ?? error),
      }),
    )
    // Exiting closes the connection, which also ends the transaction.
    .then((result) => process.send?.(result, () => process.exit(0)));
});
