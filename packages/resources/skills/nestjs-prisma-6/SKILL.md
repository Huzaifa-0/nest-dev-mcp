---
name: nestjs-prisma-6
description: Work with Prisma 5 or 6 in NestJS. Use when setting up PrismaService, changing the schema, writing queries or transactions, or mocking Prisma in tests.
metadata:
  package: '@prisma/client'
  versionRange: '>=5.0.0 <7.0.0'
---

# Prisma 5 and 6 in NestJS

## Service

```ts
// src/prisma/prisma.service.ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect(); // Fail at startup, not on the first request.
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

The connection URL comes from `env("DATABASE_URL")` in `schema.prisma`. If the generator sets `output`, import from there. Export the service from a `PrismaModule`, and call `app.enableShutdownHooks()` in `main.ts`.

## Transactions

```ts
await this.prisma.$transaction(async (tx) => {
  await tx.post.deleteMany({ where: { authorId: id } });
  await tx.user.delete({ where: { id } });
});
```

Throwing rolls back. Keep network calls out of the callback: it holds a connection and has a timeout.

## Schema changes

1. Edit `schema.prisma` and run `npx prisma migrate dev --name <change>`.
2. If types look stale, run `npx prisma generate`.
3. Deploy with `npx prisma migrate deploy`, never `migrate dev`.

## Unit tests

`{ provide: PrismaService, useValue: { user: { findUnique: jest.fn() } } }` replaces the service, so no connection is opened. For modules, use `.overrideProvider(PrismaService)`.
