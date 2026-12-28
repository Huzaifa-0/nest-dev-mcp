---
name: nestjs-testing
description: Write or fix unit and e2e tests for NestJS controllers, providers and modules using @nestjs/testing. Use when adding tests, mocking injected providers, or debugging dependency resolution errors in a testing module.
metadata:
  package: '@nestjs/testing'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Testing NestJS code

## Test runner

`@nestjs/testing` works with any runner, so use the one in `package.json`. The examples use Jest; with Vitest, import `vi` from `vitest` and write `vi.fn()`.

On NestJS 12, Jest needs Node.js 24.9 or later. Older versions fail with `ERR_REQUIRE_ASYNC_MODULE`, which is a runtime problem and not a bug in the test.

## Unit tests

Build the smallest module that contains the class under test and replace its dependencies by token:

```ts
const moduleRef = await Test.createTestingModule({
  providers: [CatsService, { provide: CatsRepository, useValue: { findOne: jest.fn() } }],
}).compile();

const service = moduleRef.get(CatsService);
```

- Use `moduleRef.get()` for singletons and `await moduleRef.resolve()` for request-scoped or transient providers.
- `Nest can't resolve dependencies of X (?)` means the token at the `?` is missing from the testing module. Provide it, or import the module that exports it.

## E2E tests

Import the real module and override only external boundaries:

```ts
const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(MailService)
  .useValue({ send: jest.fn() })
  .compile();

const app = moduleRef.createNestApplication();
await app.init();
```

- Apply the same global pipes, filters and interceptors as `main.ts`; the testing module does not run it.
- Always `await app.close()` in `afterAll`, otherwise open handles keep the test runner alive.
- With the Fastify adapter, also `await app.getHttpAdapter().getInstance().ready()` after `init()`.
