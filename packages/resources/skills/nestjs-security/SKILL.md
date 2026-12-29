---
name: nestjs-security
description: Harden a NestJS HTTP app with security headers (Helmet), CORS and rate limiting (@nestjs/throttler). Use when preparing for production, reviewing security, limiting login attempts, or fixing CORS errors, blocked Swagger or GraphiQL pages, or a rate limit that counts all users as one.
metadata:
  package: '@nestjs/core'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Securing the HTTP layer

## Headers, CORS and proxy

```ts
// src/configure-app.ts
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';

export function configureApp(app: NestExpressApplication): void {
  app.set('trust proxy', 1);
  app.use(helmet());
  app.enableCors({
    origin: ['https://app.example.com'],
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  });
}
```

Call it in `main.ts` right after `NestFactory.create()`, and in e2e tests, so both run the same setup.

- NestJS 12.1 and later have `app.useSecurityHeaders()` with the same defaults as Helmet. New projects do not need the package. Do not use both.
- On Fastify, register `@fastify/helmet` with `await app.register(helmet)`.
- **CORS is not access control.** It only tells browsers which sites may read answers. Other clients ignore it, so guards are still needed.
- `enableCors()` without `origin` allows every site. Never combine `origin: true` with `credentials: true`: any site could then act as the signed-in user.
- An origin has no path and no trailing slash. `https://app.example.com/` never matches.
- On Fastify, `PUT`, `PATCH` and `DELETE` fail in the browser unless `methods` lists them.
- If GraphiQL or Swagger pages stay blank, the Content-Security-Policy blocks their scripts. Relax it outside production only.

## Rate limiting

```ts
// src/rate-limit.module.ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

@Module({
  imports: [ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 100 }] })],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class RateLimitModule {}
```

```ts
// src/auth/login.controller.ts
import { Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

@Controller('login')
export class LoginController {
  @Post()
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  login() {
    return { ok: true };
  }
}
```

- `ttl` is in milliseconds since version 5. `@Throttle(5, 60)` is the old form.
- **Behind a proxy, every user has the proxy's address unless `trust proxy` is set,** and one busy user blocks all. Set it to the number of proxies in front of the app. Do not use `true`: clients could then fake their address with `X-Forwarded-For`.
- On Fastify, pass the address or range of the proxy as `new FastifyAdapter({ trustProxy: '10.0.0.0/8' })`.
- Counts live in memory, for each instance. With several, set `storage` to a shared one, for example Redis.
- Routes are counted separately. Use `@SkipThrottle()` for health checks.
- For logins, also limit by account name, since attackers change addresses. Override `getTracker()` in a class that extends `ThrottlerGuard`.
- The guard fails on GraphQL and WebSockets until you override `getRequestResponse()`. Search the docs for `rate limiting GraphQL`.

## Review checklist

- `list_routes` shows the guards of each route. Every route without one should be public on purpose.
- `ValidationPipe` runs globally with `whitelist: true`.
- Responses use an allowlist, not raw database rows. Error answers contain no stack traces or SQL.
- Secrets come from the environment, and the app refuses to start without them.
- Cookies are `httpOnly`, `secure` and `sameSite`. With cookie sessions, protect forms against CSRF.
- Swagger, GraphiQL and queue dashboards are not public in production.
