import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { call, connect, example, fixture, root, useEntry } from './client.js';

it.each(['auto', 'legacy'] as const)('lists its tools to %s clients', async (mode) => {
  const { tools } = await (await connect(example, mode)).listTools();
  expect(tools.map((t) => t.name).sort()).toEqual([
    'database_schema',
    'get_config',
    'inspect_provider',
    'last_error',
    'list_event_handlers',
    'list_modules',
    'list_routes',
    'read_logs',
    'record_rule',
    'search_docs',
  ]);
});

it('serves the folder given as an argument, whatever folder it starts in', async () => {
  await connect(root, 'legacy', [example]);
  expect((await call('list_modules')).json().modules).toHaveLength(2);
});

describe('basic-nest-app', () => {
  it('lists routes, optionally filtered', async () => {
    await connect(example);
    const { routes } = (await call('list_routes')).json();
    expect(routes.map((r: { method: string; path: string }) => `${r.method} ${r.path}`)).toEqual([
      'GET /cats',
      'GET /cats/:id',
    ]);
    expect((await call('list_routes', { path: ':id' })).json().routes).toHaveLength(1);
  });

  it('lists modules', async () => {
    await connect(example);
    expect((await call('list_modules')).json().modules).toEqual([
      {
        name: 'AppModule',
        global: false,
        imports: ['CatsModule'],
        controllers: [],
        providers: [],
        exports: [],
      },
      {
        name: 'CatsModule',
        global: false,
        imports: [],
        controllers: ['CatsController'],
        providers: ['CatsService'],
        exports: ['CatsService'],
      },
    ]);
  });
});

describe('when the app cannot be loaded', () => {
  it.each([
    ['throws', 'nest-11/broken.cjs', /cannot connect with DB_PASSWORD=\[redacted\]/],
    ['exits', 'nest-11/exits.cjs', /exited with code 3/],
  ])('reports an app that %s and keeps serving', async (_name, entry, message) => {
    useEntry(fixture(entry));
    await connect(root);
    const result = await call('list_routes');
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(message);
    expect(result.text).not.toContain('hunter2');
    expect((await call('last_error')).isError).toBe(false);
  });

  it('asks for a build when there is no output', async () => {
    await connect(root);
    expect((await call('list_modules')).text).toMatch(/Build the app first/);
  });
});

it('picks up rebuilds and warns about stale ones', async () => {
  const write = (path: string, text: string, seconds: number) => {
    writeFileSync(join(root, path), text);
    utimesSync(join(root, path), seconds, seconds);
  };
  const build = (name: string) =>
    `const { Module } = require('@nestjs/common');
    class ${name} {} Module({})(${name}); exports.AppModule = ${name};`;
  mkdirSync(join(root, 'dist'));
  mkdirSync(join(root, 'src'));
  symlinkSync(fixture('nest-11/node_modules'), join(root, 'node_modules'), 'junction');

  write('src/app.module.ts', '', 1000);
  write('dist/app.module.js', build('First'), 2000);
  await connect(root);
  const first = (await call('list_modules')).json();
  expect(first.modules[0].name).toBe('First');
  expect(first.warning).toBeUndefined();

  write('src/app.module.ts', '', 3000);
  expect((await call('list_modules')).json().warning).toMatch(/Rebuild/);

  write('dist/app.module.js', build('Second'), 4000);
  const second = (await call('list_modules')).json();
  expect(second.modules[0].name).toBe('Second');
  expect(second.warning).toBeUndefined();
});

describe('last_error', () => {
  it('explains the setup when nothing is recorded', async () => {
    await connect(root);
    expect((await call('last_error')).text).toContain('@nest-boost/cli/logger');
  });

  it('returns the newest error, skipping other levels and broken lines', async () => {
    mkdirSync(join(root, '.nest-boost'));
    const line = (level: string, message: string) => JSON.stringify({ level, message });
    writeFileSync(
      join(root, '.nest-boost/logs.ndjson'),
      [line('error', 'old'), line('fatal', 'new'), line('log', 'fine'), '{"level":"err'].join('\n'),
    );
    await connect(root);
    expect((await call('last_error')).json()).toEqual({ level: 'fatal', message: 'new' });
  });
});
