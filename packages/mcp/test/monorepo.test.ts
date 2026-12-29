import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { call, connect, fixture, root } from './client.js';
import { linkModules } from './link.js';

function write(path: string, content: string | object) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
}

/** Two bundled apps as nest build leaves them: no file exports the root module. */
function setUp(major: string, type: 'commonjs' | 'module') {
  const esm = type === 'module';
  linkModules(fixture(`nest-${major}`), root);
  write('package.json', { type });
  write('nest-cli.json', {
    monorepo: true,
    root: 'apps/shop',
    projects: {
      admin: { type: 'application', root: 'apps/admin', sourceRoot: 'apps/admin/src' },
      shared: { type: 'library', root: 'libs/shared', sourceRoot: 'libs/shared/src' },
      shop: { type: 'application', root: 'apps/shop', sourceRoot: 'apps/shop/src' },
    },
  });
  const main = (name: string) => `
    ${esm ? `import { Controller, Get, Module } from '@nestjs/common'; import { NestFactory } from '@nestjs/core';` : `const { Controller, Get, Module } = require('@nestjs/common'); const { NestFactory } = require('@nestjs/core');`}
    class ${name}Controller { list() {} }
    Reflect.decorate([Get('${name}')], ${name}Controller.prototype, 'list', Object.getOwnPropertyDescriptor(${name}Controller.prototype, 'list'));
    Reflect.decorate([Controller()], ${name}Controller);
    class ${name}Module {}
    const useFactory = () => { throw new Error('providers must not be created'); };
    Reflect.decorate([Module({ controllers: [${name}Controller], providers: [{ provide: 'X', useFactory }] })], ${name}Module);
    async function bootstrap() {
      const app = await NestFactory.create(${name}Module);
      process.exit(3);
    }
    ${esm ? 'await ' : ''}bootstrap();`;
  write('dist/apps/admin/main.js', main('Admin'));
  // Where tsc puts it once the app imports a library.
  write('dist/apps/shop/apps/shop/src/main.js', main('Shop'));
}

describe.each([
  ['10', 'commonjs'],
  ['11', 'commonjs'],
  ['12', 'commonjs'],
  ['12', 'module'],
] as const)('NestJS %s monorepo (%s)', (major, type) => {
  it('reads each app from its main file without starting it', async () => {
    setUp(major, type);
    await connect(root);
    const shop = (await call('list_routes')).json();
    expect(shop).toMatchObject({ project: 'shop', routes: [{ handler: 'ShopController.list' }] });
    const admin = (await call('list_modules', { project: 'admin' })).json();
    expect(admin).toMatchObject({ project: 'admin', modules: [{ name: 'AdminModule' }] });
  });
});

describe('choosing an app', () => {
  beforeEach(() => setUp('12', 'commonjs'));
  const schemaOf = async (tool: string) =>
    (await (await connect(root)).listTools()).tools.find((t) => t.name === tool)?.inputSchema
      .properties;

  it('names the apps, and explains what is wrong', async () => {
    expect(await schemaOf('list_routes')).toMatchObject({
      project: { description: expect.stringContaining('admin, shop') },
    });
    expect((await call('list_routes', { project: 'shared' })).text).toMatch(
      /Unknown "project".*admin, shop/,
    );
    write('dist/apps/admin/main.js', 'console.log("Nest application successfully started")');
    expect((await call('list_routes', { project: 'admin' })).text).toMatch(/bundled into it/);
  });

  it('takes apps of other build tools from the config, and warns about outdated builds', async () => {
    write('nest-dev-mcp.json', {
      agents: [],
      mcp: { projects: { a: 'dist/apps/admin/main.js', b: 'nope.js' } },
    });
    await connect(root);
    expect((await call('list_routes')).text).toMatch(/Pass "project".*a, b/);
    expect((await call('list_routes', { project: 'a' })).json().routes).toHaveLength(1);
    expect((await call('list_routes', { project: 'b' })).text).toMatch(/No build output for b/);

    write('nest-dev-mcp.json', { agents: [] });
    expect((await call('list_routes')).json().warning).toBeUndefined();
    write('libs/shared/src/a.ts', '');
    expect((await call('list_routes')).json().warning).toMatch(/Rebuild/);
  });

  it('does not mention projects in a single app', async () => {
    write('nest-cli.json', { sourceRoot: 'src' });
    expect(await schemaOf('list_routes')).not.toHaveProperty('project');
    // A bundled single app is found through its main file too.
    write('dist/main.js', 'require("./apps/admin/main.js"); /* NestFactory */');
    expect((await call('list_routes')).json().routes).toHaveLength(1);
  });
});

describe.each([
  ['0.x', '11', 'commonjs'],
  ['0.x', '11', 'module'],
  ['1.0', '12', 'module'],
] as const)('Drizzle %s with NestJS %s (%s)', (_version, major, type) => {
  it('finds the tables, although Nest does not know them', async () => {
    linkModules(fixture(`nest-${major}`), root);
    write('package.json', { type, dependencies: { 'drizzle-orm': '*' } });
    const tables = JSON.stringify(fixture('drizzle-tables.cjs'));
    write(
      'dist/main.js',
      type === 'module'
        ? `import { createRequire } from 'node:module'; import * as orm from 'drizzle-orm'; import * as pg from 'drizzle-orm/pg-core';
           import { NestFactory } from '@nestjs/core'; import { Module } from '@nestjs/common';
           createRequire(import.meta.url)(${tables})(orm, pg);
           class AppModule {}; Reflect.decorate([Module({})], AppModule); await NestFactory.create(AppModule);`
        : `require(${tables})(require('drizzle-orm'), require('drizzle-orm/pg-core'));
           class AppModule {}; require('@nestjs/common').Module({})(AppModule); exports.AppModule = AppModule;`,
    );
    await connect(root);
    const [drizzle] = (await call('database_schema')).json().databases;
    expect(drizzle).toEqual({
      orm: 'drizzle',
      tables: [
        {
          name: 'users',
          columns: [
            { name: 'id', type: 'integer', primary: true, generated: true },
            { name: 'first_name', property: 'firstName', type: 'text' },
            {
              name: 'role',
              type: 'text',
              nullable: true,
              enum: ['admin', 'user'],
              default: 'user',
            },
            { name: 'code', type: 'text', nullable: true, default: 'gen_random_uuid()' },
          ],
          relations: [],
          indexes: [
            { columns: ['code'], unique: true },
            { columns: ['first_name'], unique: false },
          ],
        },
        {
          name: 'blog.posts',
          columns: [
            { name: 'user_id', property: 'userId', type: 'integer', primary: true },
            { name: 'slug', type: 'text', primary: true },
          ],
          relations: [
            { columns: ['user_id'], target: 'users', targetColumns: ['id'], onDelete: 'cascade' },
          ],
          indexes: [],
        },
      ],
    });
    expect(
      (await call('database_schema', { table: 'post' })).json().databases[0].tables,
    ).toHaveLength(1);
  });
});
