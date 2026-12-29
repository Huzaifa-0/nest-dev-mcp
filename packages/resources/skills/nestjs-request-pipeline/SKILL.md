---
name: nestjs-request-pipeline
description: Write or fix NestJS interceptors, pipes, exception filters and response serialization, and choose between them. Use when shaping responses or errors, hiding fields such as passwords, timing or wrapping handlers, or when one of these does not run or runs in the wrong order.
metadata:
  package: '@nestjs/core'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Request pipeline

| Job                                             | Use              |
| ----------------------------------------------- | ---------------- |
| Work before a route is chosen, raw request      | Middleware       |
| Allow or refuse                                 | Guard            |
| Convert or validate one argument                | Pipe             |
| Change the result, measure, or wrap the handler | Interceptor      |
| Turn an error into a response                   | Exception filter |

Order: middleware, guards, interceptors, pipes, handler, interceptors again in reverse. Each level runs global, controller, then route. Filters go the other way: the most specific one that matches handles the error, and no other filter sees it.

## Interceptor

```ts
// src/common/timing.interceptor.ts
import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { finalize, Observable } from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = performance.now();
    const name = `${context.getClass().name}.${context.getHandler().name}`;
    return next
      .handle()
      .pipe(finalize(() => this.logger.log(`${name} ${Math.round(performance.now() - start)} ms`)));
  }
}
```

- Code before `next.handle()` runs before the handler. Everything after it belongs in `pipe()`: `map` changes the result, `tap` only sees successes, `finalize` runs in both cases.
- `map` has no effect when the handler injects `@Res()`. Use `@Res({ passthrough: true })` and return the value.

## Exception filter

Let services throw their own errors, and map them to HTTP in one place:

```ts
// src/common/missing-record.filter.ts
import { ArgumentsHost, Catch, ExceptionFilter, NotFoundException } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

export class MissingRecordError extends Error {}

@Catch(MissingRecordError)
export class MissingRecordFilter implements ExceptionFilter<MissingRecordError> {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: MissingRecordError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<unknown>();
    const answer = new NotFoundException(error.message);
    this.adapterHost.httpAdapter.reply(response, answer.getResponse(), answer.getStatus());
  }
}
```

- `httpAdapter.reply()` works on Express and Fastify. `response.status().json()` is Express only.
- To log unknown errors and keep the default answer, extend `BaseExceptionFilter` and call `super.catch()`.
- Do not send `error.message` of an unknown error to the client. Nest answers those with a plain 500.

## Hiding fields

```ts
// src/users/user-response.dto.ts
import { Expose } from 'class-transformer';

export class UserResponse {
  @Expose()
  id!: number;

  @Expose()
  name!: string;
}
```

```ts
// src/users/users.controller.ts
import {
  ClassSerializerInterceptor,
  Controller,
  Get,
  SerializeOptions,
  UseInterceptors,
} from '@nestjs/common';
import { UserResponse } from './user-response.dto';

@Controller('users')
@UseInterceptors(ClassSerializerInterceptor)
@SerializeOptions({ type: UserResponse, excludeExtraneousValues: true })
export class UsersController {
  @Get()
  findAll(): UserResponse[] {
    const rows = [{ id: 1, name: 'Ada', passwordHash: 'secret' }];
    return rows;
  }
}
```

- This is an allowlist: a new database column stays private until it gets `@Expose()`.
- Without `type`, class-transformer decorators only work on class instances. A plain object, such as a Prisma row or a spread entity, is sent with every field, even when the return type says otherwise.
- On NestJS 12, projects that use Zod or a similar library can use `StandardSchemaSerializerInterceptor` with `@SerializeOptions({ schema })`.

## Registering globally

Use `{ provide: APP_INTERCEPTOR, useClass: TimingInterceptor }`, and `APP_FILTER` or `APP_PIPE` for the others. They can inject dependencies, and tests that load the module get them too. Those added with `app.useGlobal...()` in `main.ts` are missing from such tests.

## Common mistakes

- With two global filters, the last one registered is asked first. Register a catch-all `@Catch()` filter before the specific ones.
- Errors thrown in middleware only reach global filters.
- An error in a timer or in a promise nobody awaits never reaches a filter. It can stop the process.
- A global guard, interceptor or filter can also run for GraphQL, messages and, from NestJS 12, WebSockets. Check `context.getType()` before `switchToHttp()`.

`list_routes` shows which guards, interceptors, pipes and filters each route really has.
