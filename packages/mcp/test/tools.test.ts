import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { call, connect, example, fixture, root, useEntry } from './client.js';

function write(path: string, content: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

async function open(entry: string) {
  useEntry(fixture(entry));
  await connect(root);
}

describe.each(['10', '11', '12'])('NestJS %s', (major) => {
  it('explains how providers are wired, even when Nest could not start the app', async () => {
    await open(`nest-${major}/wiring.cjs`);
    const orders = (await call('inspect_provider', { name: 'orders' })).json().providers[0];
    expect(orders).toMatchObject({ kind: 'class', module: 'AppModule', scope: 'request' });
    expect(orders.usedBy).toEqual(['AppModule: ALIAS', 'AppModule: OrdersController']);
    expect(orders.dependencies).toEqual([
      { name: 'Shared', from: 'SharedModule' },
      { name: 'Hidden', from: null },
      { name: 'CONFIG', from: 'AppModule' },
      { name: 'Shared', from: 'SharedModule' },
      { name: 'MISSING', from: null, optional: true },
      { name: 'undefined', from: null, note: expect.stringContaining('circular import') },
      { name: 'ModuleRef', from: 'AppModule' },
      { name: 'REQUEST', from: 'NestJS' },
      { name: 'CACHE', from: 'AppModule', property: 'cache' },
    ]);

    const one = async (name: string) =>
      (await call('inspect_provider', { name })).json().providers[0];
    expect(await one('ALIAS')).toMatchObject({ kind: 'alias', implementation: 'Orders' });
    expect(await one('SWAPPED')).toMatchObject({ kind: 'class', implementation: 'Jobs' });
    expect(await one('CACHE')).toMatchObject({
      kind: 'factory',
      dependencies: [
        { name: 'Shared', from: 'SharedModule' },
        { name: 'NOPE', from: null, optional: true },
      ],
    });
    const value = await call('inspect_provider', { name: 'CONFIG' });
    expect(value.json().providers[0].kind).toBe('value');
    expect(value.text).not.toContain('hunter2');
    expect((await call('inspect_provider', { name: 'zzz' })).isError).toBe(true);
  });

  it('lists every kind of handler', async () => {
    await open(`nest-${major}/wiring.cjs`);
    const { handlers } = (await call('list_event_handlers')).json();
    const rows = handlers.map((h: { kind: string; on: unknown; handler: string }) => [
      h.kind,
      h.on,
      h.handler,
    ]);
    expect(rows).toEqual([
      ['message-pattern', { cmd: 'sum' }, 'RpcController.sum'],
      ['event-pattern', 'order.paid', 'RpcController.paid'],
      ['event', 'order.updated', 'Jobs.created'],
      ['event', 'order.created', 'Jobs.created'],
      ['cron', '0 0 * * *', 'Jobs.nightly'],
      ['interval', '5000 ms', 'Jobs.poll'],
      ['timeout', '10 ms', 'Jobs.once'],
      ['websocket', 'chat', 'ChatGateway.message'],
      ['queue', { queue: 'mail' }, 'Mails.process'],
      ['queue-event', 'failed', 'Mails.failed'],
      ['queue', { queue: 'old-mail', job: 'send' }, 'OldMails.send'],
      ['command', 'CreateOrder', 'CreateOrderHandler.execute'],
      ['query', 'GetOrder', 'GetOrderHandler.execute'],
      ['cqrs-event', 'OrderCreated', 'OrderCreatedHandler.handle'],
      ['saga', 'event stream', 'OrderSagas.ship'],
    ]);
    expect((await call('list_event_handlers', { contains: 'ROOM' })).json().handlers).toEqual([
      expect.objectContaining({ options: { port: 81, namespace: 'room' } }),
    ]);
  });

  it('describes TypeORM and Mongoose schemas without connecting', async () => {
    await open(`nest-${major}/data.cjs`);
    const all = await call('database_schema');
    expect(all.json().databases.map((d: { orm: string }) => d.orm)).toEqual([
      'typeorm',
      'mongoose',
    ]);
    expect(all.text).not.toContain('hunter2');

    const [typeorm] = (await call('database_schema', { table: 'book' })).json().databases;
    expect(typeorm.tables).toEqual([
      {
        name: 'book',
        entity: 'Book',
        columns: [
          { name: 'id', type: 'varchar', primary: true, generated: 'uuid' },
          { name: 'status', type: 'varchar', enum: ['draft', 'out'], default: 'draft' },
          // Named by the app's own naming strategy.
          {
            name: 'created_at',
            property: 'createdAt',
            type: 'datetime',
            default: "datetime('now')",
          },
          { name: 'authorId', property: 'author.id', type: 'integer', nullable: true },
        ],
        relations: [
          {
            property: 'author',
            type: 'many-to-one',
            target: 'authors',
            columns: ['authorId'],
            onDelete: 'CASCADE',
          },
        ],
        indexes: [{ columns: ['status', 'created_at'], unique: false }],
      },
    ]);

    const [, mongoose] = (await call('database_schema', { table: 'cats' })).json().databases;
    expect(mongoose.tables.map((t: { entity: string }) => t.entity)).toEqual(['Cat', 'Lion']);
    expect(mongoose.tables[1].discriminatorOf).toBe('Cat');
    expect(mongoose.tables[0]).toMatchObject({
      name: 'cats',
      fields: {
        name: { type: 'String', required: true },
        mood: { type: 'String', enum: ['happy', 'cross'], default: 'happy' },
        tags: { type: 'String[]' },
        address: { fields: { city: { type: 'String', required: true } } },
        owner: { type: 'ObjectId', ref: 'Owner' },
        friends: { type: 'ObjectId[]', ref: 'Cat' },
      },
      indexes: [{ fields: { name: 1 }, unique: true }],
    });
  });

  it('finds every dependency in an app Nest can resolve', async () => {
    // Nest accepts the wiring of this app, so anything unresolved is a bug in our lookup.
    await open(`nest-${major}/data.cjs`);
    for (const name of ['DataSource', 'EntityManager', 'Author', 'Cat']) {
      const { providers = [] } = (await call('inspect_provider', { name })).json();
      expect(providers.length, name).toBeGreaterThan(0);
      for (const { dependencies } of providers) {
        for (const d of dependencies)
          expect(d.from || d.optional, `${name}: ${d.name}`).toBeTruthy();
      }
    }
  });
});

describe('database_schema', () => {
  it('says what it could not read when options come from factories', async () => {
    await open('nest-12/data-async.cjs');
    const [typeorm, mongoose] = (await call('database_schema')).json().databases;
    expect(typeorm.notes[0]).toContain('namingStrategy');
    expect(typeorm.tables.map((t: { name: string }) => t.name)).toEqual(['authors', 'book']);
    expect(mongoose).toEqual({
      orm: 'mongoose',
      notes: [expect.stringContaining('CatModel')],
      tables: [],
    });
  });

  it('keeps working when one ORM fails', async () => {
    await open('nest-12/data-broken.cjs');
    const [typeorm, mongoose] = (await call('database_schema')).json().databases;
    expect(typeorm.error).toContain('nonsense');
    expect(mongoose.tables).toHaveLength(2);
    expect((await call('list_modules')).isError).toBe(false);
  });

  it('reads Prisma files without loading the app or showing the connection', async () => {
    write('package.json', '{}');
    write(
      'prisma/schema.prisma',
      `datasource db {\n  provider = "postgresql"\n  url = "postgres://u:hunter2@db/x"\n}\n
model User {\n  id Int @id\n  meta Json @default("{}")\n  role Role\n  @@map("app_users")\n}\n
model Post {\n  id Int @id\n}\n\nenum Role {\n  ADMIN\n}\n`,
    );
    await connect(root);
    const all = await call('database_schema');
    expect(all.text).not.toContain('hunter2');
    expect(all.json().databases).toEqual([
      expect.objectContaining({ provider: 'postgresql', files: ['prisma/schema.prisma'] }),
    ]);
    const { schema } = (await call('database_schema', { table: 'APP_USERS' })).json().databases[0];
    expect(schema).toBe(
      'model User {\n  id Int @id\n  meta Json @default("{}")\n  role Role\n  @@map("app_users")\n}\n\nenum Role {\n  ADMIN\n}',
    );
  });

  it('still answers from Prisma when the app cannot be loaded', async () => {
    write('package.json', '{"dependencies":{"mongoose":"^9.0.0"}}');
    write('schema.prisma', 'model User {\n  id Int @id\n}\n');
    await connect(root);
    const { warning, databases } = (await call('database_schema')).json();
    expect(warning).toMatch(/Only Prisma is shown.*Build the app first/);
    expect(databases[0].schema).toContain('model User');
  });

  it('follows prisma.config.ts to a folder and only names tables when there are many', async () => {
    write('package.json', '{}');
    write('prisma.config.ts', `export default defineConfig({ schema: 'db/models' });`);
    write('db/models/a.prisma', 'model First {\n  id Int @id\n}\n');
    const rest = Array.from({ length: 20 }, (_, i) => `model M${i} {\n  id Int @id\n}`);
    write('db/models/nested/b.prisma', rest.join('\n'));
    await connect(root);
    const [prisma] = (await call('database_schema')).json().databases;
    expect(prisma.files).toEqual(['db/models/a.prisma', 'db/models/nested/b.prisma']);
    expect(prisma.tables).toHaveLength(21);
    expect(prisma.schema).toBeUndefined();
  });

  it('says so when there is nothing', async () => {
    await connect(example);
    expect((await call('database_schema')).text).toMatch(/No TypeORM, Mongoose, Prisma or Drizzle/);
  });
});

it('read_logs filters and limits, newest first', async () => {
  await connect(root);
  expect((await call('read_logs')).text).toContain('nest-dev-mcp/logger');
  const line = (level: string, message: string) => JSON.stringify({ level, message });
  write('.nest-dev-mcp/logs.1.ndjson', line('log', 'Oldest'));
  write('.nest-dev-mcp/logs.ndjson', `${line('warn', 'slow query')}\n${line('log', 'started')}\n`);
  const messages = async (args: object) =>
    (await call('read_logs', { ...args })).json().map((e: { message: string }) => e.message);
  expect(await messages({})).toEqual(['started', 'slow query', 'Oldest']);
  expect(await messages({ level: 'log', limit: 1 })).toEqual(['started']);
  expect(await messages({ contains: 'OLD' })).toEqual(['Oldest']);
  expect((await call('read_logs', { limit: 0 }).catch(() => ({ isError: true }))).isError).toBe(
    true,
  );
});
