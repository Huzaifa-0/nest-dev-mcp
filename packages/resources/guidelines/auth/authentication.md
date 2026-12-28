---
package: '@nestjs/authentication'
versionRange: '^1.0.0'
order: 42
---

## Authentication

- `@nestjs/authentication` protects every route by default. Mark open routes with `@Public()`, and read the user with `@CurrentUser()`.
- `@Public()` ignores credentials. For a route that serves guests and signed-in users differently, use `@Authenticate({ optional: true })`.
- Use the package's `PasswordHasher`, `SignInService` and `TokenService`. Do not write your own hashing, session or token code.
- Lifetimes given as numbers are milliseconds. Prefer strings such as `'15m'`.
