---
name: nestjs-upgrading
description: Upgrade a NestJS app from 10 to 11 or from 11 to 12. Use when planning or doing a major upgrade, resolving peer dependency conflicts between @nestjs packages, or fixing errors that appeared after one, such as ERR_REQUIRE_ESM, ERR_REQUIRE_ASYNC_MODULE, broken wildcard routes or query strings.
metadata:
  package: '@nestjs/core'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Upgrading NestJS

One major version at a time: 10 to 11, release, then 11 to 12. Do not mix the upgrade with other changes.

## Steps

1. Make sure build and tests pass, and commit. Save the results of `list_routes`, `list_modules` and `list_event_handlers`.
2. Read the migration guide of the target version: `search_docs` with `version: 11` or `12` and `migration guide`.
3. Check Node.js against the table below, also in the Dockerfile and CI.
4. Move all `@nestjs/*` packages together. Do not use `--force` or `--legacy-peer-deps`. A conflict names a package that still needs its new version.
5. Fix compile errors, go through the list for your version, and run the tests.
6. Rebuild and compare the three tool results with the saved ones. A route, guard or handler that disappeared is a bug that tests may miss.
7. Run `npx nest-dev-mcp update`, so guidelines and skills match the new version.

| Package                 | NestJS 10 | NestJS 11 | NestJS 12         |
| ----------------------- | --------- | --------- | ----------------- |
| Node.js                 | 16+       | 20+       | 20.19+, or 22.12+ |
| Express / Fastify       | 4 / 4     | 5 / 5     | 5 / 5             |
| `@nestjs/config`        | 3         | 4         | 12                |
| `@nestjs/graphql`       | 12        | 13        | 14                |
| `@nestjs/cache-manager` | 2 or 3    | 3         | 12                |
| `@nestjs/schedule`      | 4 or 5    | 5 or 6    | 12                |
| `@nestjs/event-emitter` | 2 or 3    | 3         | 12                |
| `@nestjs/throttler`     | 6         | 6         | 6                 |

Most other `@nestjs/*` packages use the same major version as the core. Check with `npm view <package> peerDependencies`.

## 10 to 11

- **Wildcards need a name:** `files/*` becomes `files/*splat`, and `{*splat}` also matches the bare prefix. The same goes for `forRoutes('*')`. Optional parts are `{/:id}`, not `/:id?`.
- **Query strings:** `?filter[name]=x` and `?ids[]=1` are no longer parsed into objects and arrays. Call `app.set('query parser', 'extended')` if clients send them.
- **Dynamic modules** are compared by reference. `forFeature()` called twice with the same options gives two instances. Assign the module to a constant and import that where one shared instance matters.
- **Shutdown hooks** run in the reverse order of the start hooks.
- **Middleware of global modules** runs first.
- **`ConfigService.get()`** prefers values from config files over `process.env`.
- **Cache:** `store` becomes `stores` with Keyv. Old Redis entries cannot be read, so clear them.
- **`Reflector.getAllAndOverride()`** can return `undefined` in its type. Handle it in guards.
- **Fastify:** `enableCors()` allows only GET, HEAD and POST until you list `methods`.

## 11 to 12

Start with `npm i -D @nestjs/cli@latest @nestjs/schematics@latest typescript@^6`, then `npx nest upgrade --dry-run` and `npx nest upgrade`. It updates the packages, changes some options, and prints what is left. It needs a newer Node.js than the app: 22.22.3, 24.15 or 26.

- **The packages are ES modules only.** A CommonJS app can stay CommonJS, because newer Node.js can `require()` them. `ERR_REQUIRE_ESM` means Node.js is too old. AWS Lambda needs `NODE_OPTIONS=--experimental-require-module`.
- **Jest** needs Node.js 24.9 or later, or fails with `ERR_REQUIRE_ASYNC_MODULE`. Otherwise move to Vitest.
- **Lifecycle hooks** may run in another order between modules.
- **WebSocket gateways** now run global guards, pipes and interceptors. One that assumes HTTP fails there.
- **`@Optional()`** must be repeated in a subclass with its own constructor.
- **`@nestjs/config`:** Joi must be version 18 or later, and its options move to `validationOptions.libraryOptions`.
- **Terminus:** `HealthIndicator` and `HealthCheckError` are gone. Use `HealthIndicatorService`.
- **GraphQL:** `subscriptions-transport-ws` is gone. Move clients to `graphql-ws` first.
- **NATS:** replace `nats` with `@nats-io/transport-node`.
- **Fastify:** `@fastify/static` and `@fastify/multipart` need version 10.
- **`nest build --webpack`** is deprecated. Use `--builder rspack`.

Zod validation, ES modules and Vitest are optional. Do them later, as separate changes.

## Finish

Tell the user what changed in behaviour, what the tests do not cover, and which packages stayed behind.
