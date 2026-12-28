---
name: nestjs-authentication
description: Add or change sign-in with the @nestjs/authentication package. Use for sessions, bearer tokens, password hashing, public routes, reading the current user, or testing authenticated routes.
metadata:
  package: '@nestjs/authentication'
  versionRange: '^1.0.0'
---

# @nestjs/authentication

The module registers a global guard. A credential provider reads the request and returns your user, or `null` if it finds no credentials.

## Bearer tokens

```ts
// src/users/users.repository.ts
import { Injectable } from '@nestjs/common';

export interface User {
  id: string;
  email: string;
}

@Injectable()
export class UsersRepository {
  async findById(id: string): Promise<User | null> {
    return null; // Query your database here. Never return the password hash.
  }
}
```

```ts
// src/auth/jwt-auth.provider.ts
import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { type User, UsersRepository } from '../users/users.repository';

@Injectable()
export class JwtAuth extends JwtBearerProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'api' });
    registry.registerProvider(this);
  }

  // Runs after the signature and claims are verified. Null rejects the token.
  validate({ sub }: JwtClaims) {
    return sub ? this.users.findById(sub) : null;
  }
}
```

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { JwtAuth } from './auth/jwt-auth.provider';
import { UsersRepository } from './users/users.repository';

@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      useFactory: () => ({
        accessToken: {
          key: process.env.JWT_SECRET!, // At least 32 bytes
          issuer: 'https://api.example.com',
          audience: 'mobile-app',
          ttl: '15m',
        },
      }),
    }),
  ],
  providers: [JwtAuth, UsersRepository],
})
export class AppModule {}
```

- Sessions work the same way: extend `SessionCookieProvider`, and set the `session` options.
- With several providers, pass `{ order: 1 }` to `registerProvider()` for the later ones. Two with the same order fail at startup.
- Sessions and refresh tokens are kept in memory until you register a store. With `NODE_ENV=production` the app refuses to start without one.

## Signing in

- Hash with `passwordHasher.hash()`. Check with `passwordHasher.verify(password, storedHash)`, and call it even when the user is unknown: it then checks a dummy hash, so timing does not reveal which emails exist.
- Cookies: `signInService.signIn(user.id, { method: 'password' })` creates the session and sets the cookie.
- Tokens: `tokenService.issue(user.id, { method: 'password' })` returns the access and refresh tokens. `tokenService.refresh(token)` works once per token, and reuse revokes the whole family.
- Mark these routes `@Public()`.

## Testing

Password hashing is slow on purpose. In e2e tests, use `.overrideProvider(PasswordHasher).useValue(new PasswordHasher({ logN: 11 }))`.
