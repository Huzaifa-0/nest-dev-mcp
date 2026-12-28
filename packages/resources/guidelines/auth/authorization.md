---
package: '@nestjs/authorization'
versionRange: '^1.0.0'
order: 43
---

## Authorization

- `@nestjs/authorization` denies every handler that declares no check. Add `@Can(Policy, 'ability')`, or `@Can.Anyone()` when the service does the check.
- Import `AuthenticationModule` before `AuthorizationModule`.
- Check single records in the service, after loading them, with `authorizationService.authorize()`. Filter lists in the query.
