---
name: nestjs-guards
description: Write or fix NestJS guards, role checks and route metadata. Use when protecting routes, adding a custom decorator that a guard reads, registering a global guard, or replacing one in tests.
metadata:
  package: '@nestjs/core'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Guards

If the project has `@nestjs/authorization`, use its policies instead of a hand-written roles guard.

## A roles guard

```ts
// src/auth/roles.decorator.ts
import { Reflector } from '@nestjs/core';

export const Roles = Reflector.createDecorator<string[]>();
```

```ts
// src/auth/roles.guard.ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // The handler wins over the class.
    const required = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: { roles: string[] } }>();
    return required.some((role) => user?.roles.includes(role));
  }
}
```

Use it as `@Roles(['admin'])` on a handler or controller. Returning `false` answers 403. Throw `UnauthorizedException` for 401.

## Registering globally

```ts
// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

@Module({
  providers: [RolesGuard, { provide: APP_GUARD, useExisting: RolesGuard }],
})
export class AuthModule {}
```

- `APP_GUARD` guards can inject dependencies. Those passed to `app.useGlobalGuards(new RolesGuard())` cannot.
- `useExisting` lets tests replace the guard with `.overrideProvider(RolesGuard)`. With `useClass` that has no effect.
- Order: global guards, then controller, then handler. Several `APP_GUARD`s run in registration order, so register authentication before roles.

## Common mistakes

- Reading only `context.getHandler()` ignores metadata set on the controller. For a security check, that leaves routes open.
- Guards run before pipes, so `request.body` is not validated or transformed yet.
- On NestJS 10 and 11, global guards do not run for WebSocket gateways. Add `@UseGuards()` to the gateway.
- `switchToHttp()` is wrong for GraphQL, WebSockets and microservices. Check `context.getType()` when a guard serves more than HTTP.
