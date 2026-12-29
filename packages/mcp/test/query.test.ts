import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { urlHosts } from '../src/query.js';
import { call, connect, fixture, root } from './client.js';
import { linkModules } from './link.js';

// SQLite always runs. The others need a throwaway server, as in the CI "databases" job:
//   TEST_POSTGRES_URL, TEST_MYSQL_URL, TEST_MONGODB_URL
const drivers = createRequire(fixture('databases/package.json'));
const servers = {
  postgres: process.env.TEST_POSTGRES_URL,
  mysql: process.env.TEST_MYSQL_URL,
  mongodb: process.env.TEST_MONGODB_URL,
};

const configure = (mcp: object) =>
  writeFileSync(join(root, 'nest-dev-mcp.json'), JSON.stringify({ agents: [], mcp }));
const setUrl = (url: string, more = '') =>
  writeFileSync(join(root, '.env'), `DATABASE_URL="${url}"\n${more}`);

beforeEach(() => {
  linkModules(fixture('databases'), root);
  configure({ database: {} });
});

async function query(args: object) {
  const result = await call('database_query', { ...args });
  return { ...result, rows: result.isError ? [] : result.json().rows };
}

const SETUP = [
  'DROP TABLE IF EXISTS nb_child',
  'DROP TABLE IF EXISTS nb_parent',
  "CREATE TABLE nb_parent (id INTEGER NOT NULL, code VARCHAR(20) DEFAULT 'x', PRIMARY KEY (id), UNIQUE (code))",
  'CREATE TABLE nb_child (parent_id INTEGER, note VARCHAR(9), FOREIGN KEY (parent_id) REFERENCES nb_parent (id))',
  'CREATE INDEX nb_note ON nb_child (note)',
  'DROP TABLE IF EXISTS nb_users',
  'CREATE TABLE nb_users (id INTEGER, name VARCHAR(2000), password VARCHAR(50))',
  "INSERT INTO nb_users VALUES (1, 'Ann', 'hunter2'), (2, 'Bob', 'hunter2')",
];
const WRITES = [
  'DELETE FROM nb_users',
  'DROP TABLE nb_users',
  "INSERT INTO nb_users VALUES (3, 'x', 'x')",
  '/* select */ DELETE FROM nb_users',
  'COMMIT',
];

/** The checks every SQL database must pass. */
async function expectReadOnly(extra: string[]) {
  const users = async () => (await query({ sql: 'SELECT * FROM nb_users ORDER BY id' })).rows;
  const before = await users();
  expect(before).toEqual([
    { id: 1, name: 'Ann', password: '[redacted]' },
    { id: 2, name: 'Bob', password: '[redacted]' },
  ]);
  for (const sql of [...WRITES, ...extra]) {
    expect((await query({ sql })).isError, sql).toBe(true);
  }
  expect(await users()).toEqual(before);
}

/** The live schema must show the same facts for every SQL database, each in its own words. */
async function expectLiveSchema() {
  const read = async (table: string) => {
    const result = await call('database_schema', { live: true, table });
    expect(result.isError, result.text).toBe(false);
    return result.json().tables;
  };
  const [parent] = await read('nb_parent');
  expect(parent.columns).toEqual([
    { name: 'id', type: expect.stringMatching(/^int/i) },
    {
      name: 'code',
      type: expect.stringMatching(/\(20\)/),
      nullable: true,
      default: expect.stringContaining('x'),
    },
  ]);
  expect(parent.constraints).toHaveLength(2);
  expect(parent.constraints).toContain('PRIMARY KEY (id)');
  expect(parent.constraints).toContain('UNIQUE (code)');
  const [child] = await read('nb_child');
  expect(child.constraints).toContain('FOREIGN KEY (parent_id) REFERENCES nb_parent(id)');
  expect(child.constraints.join()).toMatch(/INDEX.*\(note\)/i);
}

const numbers = (n: number) =>
  `WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE n < ${n}) SELECT n FROM t`;

describe('SQLite', () => {
  beforeEach(async () => {
    mkdirSync(join(root, 'prisma'));
    const { Database } = drivers('sqlite3');
    await new Promise<void>((done, fail) => {
      const db = new Database(join(root, 'prisma/dev.db'));
      db.exec(SETUP.join(';'), () => db.close((e: Error | null) => (e ? fail(e) : done())));
    });
    setUrl('file:./dev.db');
    await connect(root);
  });

  it('reads, limits and refuses to write', async () => {
    // This driver ignores a second statement without an error.
    await query({ sql: 'SELECT 1; DELETE FROM nb_users' });
    await expectReadOnly([
      'WITH x AS (SELECT 1) DELETE FROM nb_users',
      "ATTACH DATABASE 'other.db' AS other",
    ]);
    const many = await call('database_query', { sql: numbers(500) });
    expect(many.json().rows).toHaveLength(100);
    expect(many.json().note).toContain('first 100 rows');
  });

  it('shows the real tables', expectLiveSchema);

  it('shortens long values and describes binary ones', async () => {
    const sql = "SELECT replace(hex(zeroblob(600)), '00', 'ab') AS text, x'0102' AS data";
    const [row] = (await query({ sql })).rows;
    expect(row.text).toMatch(/^(ab){250}\.\.\. \(1200 characters\)$/);
    expect(row.data).toBe('<2 bytes>');
  });

  it('stops a query that takes too long', async () => {
    const result = await query({
      sql: numbers(1e12).replace('SELECT n FROM', 'SELECT max(n) FROM'),
    });
    expect(result.text).toMatch(/The query was stopped/);
  });
});

describe.skipIf(!servers.postgres)('PostgreSQL', () => {
  const url = servers.postgres!;
  beforeAll(async () => {
    const client = new (drivers('pg').Client)(url);
    await client.connect();
    for (const sql of SETUP) await client.query(sql);
    await client.query('CREATE SCHEMA IF NOT EXISTS nb_other');
    await client.query('CREATE TABLE IF NOT EXISTS nb_other.nb_here (id int)');
    await client.query('DROP SEQUENCE IF EXISTS nb_seq; CREATE SEQUENCE nb_seq');
    await client.query(
      `CREATE OR REPLACE FUNCTION nb_wipe() RETURNS int LANGUAGE sql AS 'DELETE FROM nb_users; SELECT 1'`,
    );
    await client.end();
  });
  beforeEach(async () => {
    setUrl(url);
    await connect(root);
  });

  it('reads, limits and refuses to write', async () => {
    await expectReadOnly([
      'SELECT 1; DELETE FROM nb_users',
      'WITH x AS (DELETE FROM nb_users RETURNING *) SELECT * FROM x',
      'SELECT nb_wipe()',
      "SELECT nextval('nb_seq')",
      "SELECT set_config('transaction_read_only', 'off', false)",
      'SELECT * INTO nb_copy FROM nb_users',
      'EXPLAIN ANALYZE DELETE FROM nb_users',
      "COPY nb_users TO PROGRAM 'echo hi'",
      'SET TRANSACTION READ WRITE',
      'DO $$ BEGIN DELETE FROM nb_users; END $$',
    ]);
    expect((await query({ sql: `${numbers(1e9)};` })).rows).toHaveLength(100);
    expect((await query({ sql: 'SHOW server_version' })).rows).toHaveLength(1);
    expect((await query({ sql: 'EXPLAIN SELECT 1' })).rows.length).toBeGreaterThan(0);
  });

  it('shows the real tables', async () => {
    await expectLiveSchema();
    const other = await call('database_schema', { live: true, table: 'nb_other' });
    expect(other.json().tables[0].name).toBe('nb_other.nb_here');
  });

  it('stops slow queries and follows a Prisma schema parameter', async () => {
    expect((await query({ sql: 'SELECT pg_sleep(30)' })).text).toMatch(/statement timeout/);
    setUrl(`${url}${url.includes('?') ? '&' : '?'}schema=nb_other`);
    expect((await query({ sql: 'SELECT * FROM nb_here' })).isError).toBe(false);
  });
});

describe.skipIf(!servers.mysql)('MySQL', () => {
  const url = servers.mysql!;
  beforeAll(async () => {
    const connection = drivers('mysql2').createConnection(url);
    const run = (sql: string) =>
      new Promise<void>((done, fail) =>
        connection.query(sql, (e: Error | null) => (e ? fail(e) : done())),
      );
    for (const sql of SETUP) await run(sql);
    await run('SET GLOBAL log_bin_trust_function_creators = 1');
    await run('DROP FUNCTION IF EXISTS nb_wipe');
    await run('CREATE FUNCTION nb_wipe() RETURNS INT BEGIN DELETE FROM nb_users; RETURN 1; END');
    connection.destroy();
  });
  beforeEach(async () => {
    setUrl(url);
    await connect(root);
  });

  it('shows the real tables', expectLiveSchema);

  it('reads, limits and refuses to write', async () => {
    await expectReadOnly([
      'SELECT 1; DELETE FROM nb_users',
      'WITH x AS (SELECT 1) DELETE FROM nb_users',
      'SELECT nb_wipe()',
      "SELECT 1 INTO/**/OUTFILE 'nb.txt'",
      '/*! DELETE FROM nb_users */',
      'SELECT 1 /*!50000 , nb_wipe() */',
    ]);
    const big =
      'SELECT a.TABLE_NAME FROM information_schema.COLUMNS a, information_schema.COLUMNS b LIMIT 5000';
    expect((await query({ sql: big })).rows).toHaveLength(100);
    expect((await query({ sql: 'SHOW TABLES' })).rows.length).toBeGreaterThan(0);
  });
});

describe.skipIf(!servers.mongodb)('MongoDB', () => {
  const url = servers.mongodb!;
  const id = '64b7f0a0a0a0a0a0a0a0a0a0';
  beforeAll(async () => {
    const { MongoClient, ObjectId } = drivers('mongodb');
    const client = await MongoClient.connect(url);
    const users = client.db().collection('nb_users');
    await users.deleteMany({});
    await users.insertMany([
      { _id: new ObjectId(id), name: 'Ann', login: { password: 'hunter2' } },
      ...Array.from({ length: 150 }, (_, n) => ({ name: `user ${n}` })),
    ]);
    await client.close();
  });
  beforeEach(async () => {
    setUrl(url);
    await connect(root);
  });

  it('shows the real collections', async () => {
    const result = await call('database_schema', { live: true, table: 'nb_users' });
    expect(result.json().tables).toEqual([
      {
        name: 'nb_users',
        fields: { _id: 'ObjectId', name: 'String', login: 'Object' },
        indexes: [{ fields: { _id: 1 } }],
      },
    ]);
    expect(result.text).not.toMatch(/hunter2|Ann/);
  });

  it('finds and aggregates, but does not write or run code', async () => {
    const collection = 'nb_users';
    const ann = { _id: { $oid: id }, name: 'Ann', login: { password: '[redacted]' } };
    expect((await query({ collection, filter: { _id: { $oid: id } } })).rows).toEqual([ann]);
    expect((await query({ collection })).rows).toHaveLength(100);
    const count = () => query({ collection, pipeline: [{ $count: 'n' }] });
    expect((await count()).rows).toEqual([{ n: 151 }]);
    for (const args of [
      { pipeline: [{ $match: {} }, { $out: 'nb_copy' }] },
      { pipeline: [{ $merge: { into: 'nb_copy' } }] },
      { pipeline: [{ $facet: { a: [{ $out: 'nb_copy' }] } }] },
      { filter: { $or: [{ $where: 'sleep(1)' }] } },
      { pipeline: [{ $set: { a: { $function: { body: 'x', args: [], lang: 'js' } } } }] },
    ]) {
      expect((await query({ collection, ...args })).text).toMatch(/is not allowed/);
    }
    expect((await query({ sql: 'SELECT 1' })).text).toMatch(/pass "collection"/);
    expect((await count()).rows).toEqual([{ n: 151 }]);
  });
});

describe('limits on where and when it runs', () => {
  const tools = async () => (await (await connect(root)).listTools()).tools.map((t) => t.name);

  it('does not exist until it is turned on, and stops when turned off', async () => {
    configure({});
    expect(await tools()).not.toContain('database_query');
    configure({ database: {} });
    expect(await tools()).toContain('database_query');
    configure({});
    expect((await call('database_schema', { live: true })).text).toMatch(/is off/);
    expect((await query({ sql: 'SELECT 1' })).text).toMatch(/Reading the database is off/);
  });

  it.each([
    ['postgres://u:hunter2@db.example.com/x', /db\.example\.com is not this computer/],
    ['postgres://u:hunter2@localhost/x?host=db.example.com', /db\.example\.com/],
    ['mongodb://u:hunter2@localhost,db.example.com/x', /db\.example\.com/],
    ['mongodb+srv://u:hunter2@localhost/x', /Refused/],
    ['mysql://u:p@evil.com@db.example.com/x', /db\.example\.com/],
    ['redis://localhost', /not a supported database URL/],
  ])('refuses %s', async (url, message) => {
    setUrl(url);
    await connect(root);
    const { isError, text } = await query({ sql: 'SELECT 1', collection: 'a' });
    expect(isError).toBe(true);
    expect(text).toMatch(message);
    expect(text).not.toContain('hunter2');
  });

  it('refuses in production and without a URL', async () => {
    setUrl('postgres://localhost/x', 'NODE_ENV=production\n');
    await connect(root);
    expect((await query({ sql: 'SELECT 1' })).text).toMatch(/NODE_ENV is "production"/);
    writeFileSync(join(root, '.env'), '');
    expect((await query({ sql: 'SELECT 1' })).text).toMatch(/DATABASE_URL is not set/);
  });

  it('reads hosts from URLs', () => {
    expect(urlHosts('postgres://u:p@[::1]:5432/x')).toEqual(['[::1]']);
    expect(urlHosts('postgres:///x')).toEqual([]);
    expect(urlHosts('mongodb://a:1,b:2/?replicaSet=r')).toEqual(['a', 'b']);
  });
});

describe('get_config', () => {
  const env = ['PORT=3000', 'DB_PASS=hunter2', 'CACHE_URL=redis://u:hunter2@cache', 'EMPTY='].join(
    '\n',
  );
  beforeEach(async () => {
    writeFileSync(join(root, '.env'), env);
    writeFileSync(join(root, '.env.example'), 'PORT=\nNB_MISSING=\nEMPTY=x\n');
    await connect(root);
  });

  it('shows names, and which variables are missing', async () => {
    const result = await call('get_config');
    expect(result.json()).toEqual({
      files: [
        { file: '.env', set: ['CACHE_URL', 'DB_PASS', 'PORT'], empty: ['EMPTY'] },
        { file: '.env.example', set: ['EMPTY'], empty: ['NB_MISSING', 'PORT'] },
      ],
      missing: ['EMPTY', 'NB_MISSING'],
    });
    expect(result.text).not.toMatch(/hunter2|3000/);
  });

  it('shows values on request, without secrets', async () => {
    configure({ configValues: true });
    expect((await call('get_config')).json().files[0].set).toEqual({
      PORT: '3000',
      DB_PASS: '[redacted]',
      CACHE_URL: 'redis://u:[redacted]@cache',
    });
  });
});
