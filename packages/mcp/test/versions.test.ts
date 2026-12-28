import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { call, connect, fixture, root, useEntry } from './client.js';

describe.each([
  ['10', 'nest-10/app.module.cjs'],
  ['11', 'nest-11/app.module.cjs'],
  ['12', 'nest-12/app.module.cjs'],
  ['12', 'nest-12/app.module.mjs'],
])('NestJS %s (%s)', (major, entry) => {
  it('describes the app without creating providers', async () => {
    useEntry(fixture(entry));
    await connect(root);

    const { routes, globalEnhancers } = (await call('list_routes')).json();
    const common = {
      version: ['1'],
      module: 'CatsModule',
      pipes: [],
      interceptors: [],
    };
    const findOne = {
      ...common,
      method: 'GET',
      handler: 'CatsController.findOne',
      guards: [],
      params: [{ in: 'param', name: 'id', type: 'Number', pipes: ['ParseIntPipe'] }],
    };
    expect(globalEnhancers).toEqual([
      { kind: 'guard', name: 'RolesGuard' },
      { kind: 'filter', name: 'LogFilter' },
      { kind: 'interceptor', name: 'useFactory' },
    ]);
    expect(routes).toEqual([
      { ...findOne, path: '/admin/v/cats/:id' },
      { ...findOne, path: '/admin/v/cats/by-id/:id' },
      {
        ...common,
        method: 'POST',
        path: '/admin/v/cats',
        handler: 'CatsController.create',
        guards: ['ApiKeyGuard'],
        params: [{ in: 'body', type: 'CreateCatDto' }],
      },
      {
        ...common,
        method: 'GET',
        path: '/admin/v/cats/health',
        handler: 'CatsController.health',
        guards: [],
        params: [],
      },
    ]);

    const { nestVersion, modules } = (await call('list_modules')).json();
    expect(nestVersion.split('.')[0]).toBe(major);
    expect(modules.find((m: { name: string }) => m.name === 'CatsModule')).toMatchObject({
      providers: ['Dangerous', 'DB', 'APP_GUARD', 'LogFilter', 'APP_FILTER', 'APP_INTERCEPTOR'],
      exports: ['DB'],
    });
  });
});

it('ships fixtures that match their folder', () => {
  // Guards against a dependency bump silently testing one version twice.
  for (const major of ['10', '11', '12']) {
    const file = fixture(`nest-${major}/node_modules/@nestjs/core/package.json`);
    expect(JSON.parse(readFileSync(file, 'utf8')).version.split('.')[0]).toBe(major);
  }
});
