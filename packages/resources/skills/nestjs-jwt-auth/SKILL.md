---
name: nestjs-jwt-auth
description: Add or change JWT authentication in NestJS with @nestjs/jwt. Use when issuing access tokens, writing a bearer token guard, making routes public, or debugging 401 responses.
metadata:
  package: '@nestjs/jwt'
  versionRange: '>=10.0.0 <13.0.0'
---

# JWT authentication

If the project uses `@nestjs/passport`, keep its strategy and guard classes and use this only for issuing tokens.

## Module

```ts
// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard } from './auth.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService], // Needs ConfigModule.forRoot({ isGlobal: true })
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '15m', algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  providers: [AuthGuard, { provide: APP_GUARD, useExisting: AuthGuard }],
})
export class AuthModule {}
```

## Guard

```ts
// src/auth/public.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
```

```ts
// src/auth/auth.guard.ts
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC } from './public.decorator';

export interface JwtPayload {
  sub: string;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context
      .switchToHttp()
      .getRequest<{ headers: { authorization?: string }; user?: JwtPayload }>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    try {
      request.user = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }
}
```

## Issuing tokens

`await this.jwt.signAsync({ sub: user.id })`. Mark the sign-in route `@Public()`.

- Store passwords with a slow, salted hash (argon2, scrypt or bcrypt). Give the same answer for an unknown email and a wrong password.
- A signed token stays valid until it expires. To block a user at once, look the user up in the guard, or use short tokens with revocable refresh tokens.

## Debugging a 401

1. Signing and verifying must use the same `JwtModule` registration. A second one with other options has another secret.
2. The header must be `Authorization: Bearer <token>`.
3. A number in `expiresIn` is seconds. A numeric string such as `'60'` is milliseconds.
