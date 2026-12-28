---
package: '@nestjs/passport'
versionRange: '>=10.0.0 <13.0.0'
order: 41
---

## Passport

- Passport puts whatever a strategy's `validate()` returns on `request.user`. Throw `UnauthorizedException` when the user is not valid.
- Extend `AuthGuard('jwt')` in a named class such as `JwtAuthGuard` instead of repeating the strategy name.
