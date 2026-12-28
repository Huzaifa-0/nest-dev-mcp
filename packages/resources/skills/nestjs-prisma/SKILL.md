---
name: nestjs-prisma
description: Work with Prisma 7 in NestJS. Use when setting up PrismaService, changing the schema, writing queries or transactions, or mocking Prisma in tests.
metadata:
  package: '@prisma/client'
  versionRange: '^7.0.0'
---

# Prisma 7 in NestJS

## Generator

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}
```

In a CommonJS project, also set `moduleFormat = "cjs"`. The generated client is not committed, so run `npx prisma generate` before building in CI.

## Service

```ts
// src/prisma/prisma.service.ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService) {
    super({
      adapter: new PrismaPg({ connectionString: config.getOrThrow<string>('DATABASE_URL') }),
    });
  }

  async onModuleInit() {
    await this.$connect(); // Fail at startup, not on the first request.
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

Other databases use another adapter: `@prisma/adapter-better-sqlite3`, `@prisma/adapter-mariadb` or `@prisma/adapter-mssql`. Export the service from a `PrismaModule`, and call `app.enableShutdownHooks()` in `main.ts`.

## Transactions

```ts
await this.prisma.$transaction(async (tx) => {
  await tx.post.deleteMany({ where: { authorId: id } });
  await tx.user.delete({ where: { id } });
});
```

Throwing rolls back. Keep network calls out of the callback: it holds a connection and has a timeout.

## Schema changes

1. Edit the schema and run `npx prisma migrate dev --name <change>`.
2. Run `npx prisma generate`. In Prisma 7, `migrate dev` does not do it for you.
3. Deploy with `npx prisma migrate deploy`, never `migrate dev`.

If types look stale, the client was not regenerated.

## Unit tests

`{ provide: PrismaService, useValue: { user: { findUnique: jest.fn() } } }` replaces the service, so no connection is opened. For modules, use `.overrideProvider(PrismaService)`.
