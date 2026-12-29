---
name: nestjs-caching
description: Cache data and responses in NestJS with @nestjs/cache-manager, in memory or in Redis. Use when adding a cache, setting a TTL, clearing stale entries, caching GET routes, moving from the old store option to Keyv, or when users see each other's data.
metadata:
  package: '@nestjs/cache-manager'
  versionRange: '^3.0.0 || ^12.0.0'
---

# Caching

Version 3 and later use Keyv stores. Code with `store: redisStore` or `cache-manager-redis-store` is for version 2 and does not work here.

## Setup with Redis

```sh
npm install @nestjs/cache-manager cache-manager keyv @keyv/redis
```

```ts
// src/cache/app-cache.module.ts
import { createKeyv } from '@keyv/redis';
import { CacheModule } from '@nestjs/cache-manager';
import { Logger, Module } from '@nestjs/common';

@Module({
  imports: [
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: () => {
        const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
        const redis = createKeyv(
          { url, disableOfflineQueue: true },
          { namespace: 'shop', connectionTimeout: 500, throwOnConnectError: false },
        );
        const logger = new Logger('Cache');
        redis.on('error', (error: Error) => logger.error(error.message));
        return { stores: [redis], ttl: 60_000 };
      },
    }),
  ],
})
export class AppCacheModule {}
```

- Every TTL is in milliseconds. Without one, entries never expire.
- `CacheModule.register()` alone keeps entries in the memory of one process, without a size limit. That is fine for one instance and few keys.
- **With the default options, every request that uses the cache hangs while Redis is down.** The options above turn an outage into a cache miss. They need `@keyv/redis` 5 or later.
- Keep the `error` listener. Without it, a lost connection can crash the app.
- The first entry of `stores` is asked first, then the next. Put memory before Redis for two levels, and give memory a short TTL, since other instances cannot clear it.

## Caching data

```ts
// src/products/products.service.ts
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { type Product, ProductsRepository } from './products.repository';

@Injectable()
export class ProductsService {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly products: ProductsRepository,
  ) {}

  find(id: number): Promise<Product> {
    return this.cache.wrap(`product:${id}`, () => this.products.findOrFail(id), 30_000);
  }

  async rename(id: number, name: string): Promise<void> {
    await this.products.rename(id, name);
    await this.cache.del(`product:${id}`);
  }
}
```

- `wrap()` loads and stores on a miss, and runs the function once for parallel calls in the same process.
- `undefined` is not stored. To remember that something does not exist, cache an object such as `{ found: false }`.
- Delete the key after the change is saved, not before, or a parallel read stores the old value again.
- Redis stores JSON: dates come back as strings and class instances as plain objects. The memory store returns the same object each time, so do not change it.
- Do not cache entities you plan to save again.

## Caching GET responses

`CacheInterceptor` uses the URL as the key. **It ignores who is asking, so on a route whose answer depends on the user, the first user's data goes to everyone.** Use it only for public data, or add the user to the key:

```ts
// src/cache/user-cache.interceptor.ts
import { CacheInterceptor } from '@nestjs/cache-manager';
import { ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export class UserCacheInterceptor extends CacheInterceptor {
  protected trackBy(context: ExecutionContext): string | undefined {
    const key = super.trackBy(context) as string | undefined;
    const { user } = context.switchToHttp().getRequest<{ user?: { id: string } }>();
    return key && user ? `${key}:user:${user.id}` : undefined;
  }
}
```

- Returning `undefined` skips the cache.
- Set the time with `@CacheTTL(5000)`. `@CacheKey('name')` replaces the URL, so on a route with parameters every id would share one entry.
- Only GET is cached, and never routes that use `@Res()`. The `X-Cache` response header shows `HIT` or `MISS`.
- Do not register it with `APP_INTERCEPTOR`, and do not use it with GraphQL.

## In tests

Provide a fake: `{ provide: CACHE_MANAGER, useValue: { wrap: (_key, load) => load(), del: jest.fn() } }`.
