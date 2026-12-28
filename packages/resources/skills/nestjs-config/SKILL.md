---
name: nestjs-config
description: Manage configuration in NestJS with @nestjs/config. Use when adding environment variables, validating them, creating typed config namespaces, or configuring another module from ConfigService.
metadata:
  package: '@nestjs/config'
  versionRange: '>=3.0.0 <13.0.0'
---

# Configuration

## A typed namespace

```ts
// src/config/database.config.ts
import { registerAs } from '@nestjs/config';

export default registerAs('database', () => ({
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
}));
```

```ts
// src/database/database.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import databaseConfig from '../config/database.config';

@Injectable()
export class DatabaseService {
  constructor(
    @Inject(databaseConfig.KEY)
    private readonly config: ConfigType<typeof databaseConfig>,
  ) {}

  get address(): string {
    return `${this.config.host}:${this.config.port}`;
  }
}
```

Load it with `ConfigModule.forRoot({ isGlobal: true, load: [databaseConfig] })`, or with `ConfigModule.forFeature(databaseConfig)` in one feature module.

## Validating at startup

`validate` works with every version and library. It is synchronous, gets all variables, and returns the converted ones:

```ts
// src/config/env.validation.ts
export function validate(env: Record<string, unknown>) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port)) throw new Error('PORT must be an integer');
  if (!env.DATABASE_HOST) throw new Error('DATABASE_HOST is required');
  return { ...env, PORT: port };
}
```

Pass it as `ConfigModule.forRoot({ validate })`. If the project already uses `validationSchema`, extend that schema instead.

## Configuring another module

```ts
// src/config/typed-config.ts
import { ConfigModule, ConfigService } from '@nestjs/config';

export const asyncOptions = {
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({ url: config.getOrThrow<string>('DATABASE_URL') }),
};
```

Pass an object like this to `forRootAsync()` or `registerAsync()`.

## Common mistakes

- `process.env` read at the top level of a file or in a decorator runs before `.env` is loaded. Move it into a factory.
- With several `envFilePath` entries, the first file that has a variable wins. A real environment variable wins over all of them.
- In `main.ts`, use `app.get(ConfigService)`.
