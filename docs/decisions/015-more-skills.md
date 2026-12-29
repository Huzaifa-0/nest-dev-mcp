# 015: Ten more skills

Status: accepted

Added in 0.3.0: request pipeline, GraphQL, microservices, WebSockets, caching, scheduling, events, security, health checks and upgrading. That makes 24.

- **One package per skill.** Scheduling and events, and security and health checks, were planned as two skills. They became four, because a skill is chosen by one package and nobody should get advice for a package they do not use.
- **No new guidelines.** Guidelines are always loaded and their size is limited by a test. Skills cost only their description until they are needed.
- **Samples were compiled and run** on NestJS 10, 11 and 12, with checks for what the text claims. That corrected several statements that came from the docs or from memory:
  - Global guards, pipes and interceptors run for WebSocket gateways only from NestJS 12. The current docs do not say so.
  - With the default options of `@keyv/redis`, requests hang while Redis is down.
  - A second `ScheduleModule.forRoot()` runs jobs twice from NestJS 11, not on 10.
  - `HealthIndicatorService` is not exported before `@nestjs/terminus` 11, so that skill starts there.
- **Not covered on purpose:** `@nestjs/cache-manager` 2 and `@nestjs/terminus` 10, whose setup is different and outdated.
- **Left out until someone asks:** MikroORM, Sequelize, CQRS, outbox, locks, idempotency, workflows, mail, i18n.
