---
package: '@nestjs/config'
versionRange: '>=3.0.0 <13.0.0'
order: 30
---

## Configuration

- Read configuration through `ConfigService` or a `registerAs()` namespace. Keep `process.env` out of providers and controllers.
- Use `getOrThrow()` for required values, so a missing one fails at startup.
- Environment variables are strings. `get<number>('PORT')` only changes the type; convert values in the validation step or in a `registerAs()` factory.
- Add new variables to the validation schema and to the example env file. Never commit real secrets.
