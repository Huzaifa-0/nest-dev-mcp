---
name: nestjs-health-checks
description: Add liveness and readiness endpoints to NestJS with @nestjs/terminus. Use when deploying to Kubernetes, Docker or a load balancer, checking a database, Redis or another service, writing a custom health indicator, or replacing HealthCheckError.
metadata:
  package: '@nestjs/terminus'
  versionRange: '^11.0.0 || ^12.0.0'
---

# Health checks

Two endpoints answer two questions:

- **Live:** is the process broken? A failure restarts the container. Check nothing external, because a restart does not repair a database, and all instances would restart together.
- **Ready:** can it serve requests now? A failure stops traffic to this instance. Check only what it cannot work without.

```ts
// src/health/redis.health.ts
import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { RedisService } from './redis.service';

@Injectable()
export class RedisHealth {
  constructor(
    private readonly indicators: HealthIndicatorService,
    private readonly redis: RedisService,
  ) {}

  async check(key: string) {
    const indicator = this.indicators.check(key);
    try {
      await this.redis.ping();
      return indicator.up();
    } catch {
      return indicator.down('not reachable');
    }
  }
}
```

```ts
// src/health/health.controller.ts
import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { RedisHealth } from './redis.health';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly redis: RedisHealth,
  ) {}

  @Get('live')
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([() => this.redis.check('redis')]);
  }
}
```

Import `TerminusModule` in the module, and list `RedisHealth` in `providers`. The answer is 200, or 503 if a check is down.

- Built-in checks: inject `TypeOrmHealthIndicator`, `MongooseHealthIndicator`, `PrismaHealthIndicator` and others, and call `pingCheck('database')`. Prisma also needs the client: `pingCheck('database', prisma)`.
- Give every check a time limit shorter than the one of the orchestrator. A check that hangs is worse than one that fails. Use `pingCheck('database', { timeout: 1500 })`, or `.withTimeout(1500)` on version 12.
- Pass functions, `() => this.redis.check('redis')`, not the result of the call.

## Keep the endpoints reachable

Global features apply here too. Mark the controller as public for your auth guard, add `@SkipThrottle()` if there is a rate limit, and check that the probe's path includes the global prefix and version. `list_routes` shows the guards.

The answer lists your dependencies and may contain error texts. Keep it inside the network, or return only the status.

## Shutdown

Call `app.enableShutdownHooks()`, or `SIGTERM` stops the process in the middle of requests. `TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5000 })` waits before closing, so the load balancer can notice first.

## Old code

`HealthIndicator`, `getStatus()` and `throw new HealthCheckError()` are deprecated in version 11 and removed in 12. Use `HealthIndicatorService` as above, and return `down()` instead of throwing.
