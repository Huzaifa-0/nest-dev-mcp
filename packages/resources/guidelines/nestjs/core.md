---
package: '@nestjs/core'
versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
order: 10
---

## NestJS

- Organise code by feature module. A module exports only the providers other modules need.
- Keep controllers thin: they map HTTP to service calls. Business logic lives in providers.
- Use constructor injection. Do not instantiate providers with `new` in application code.
- Import the module that exports a provider; do not list the same provider in several modules, which creates separate instances.
- Throw the built-in HTTP exceptions (`NotFoundException`, `BadRequestException`, ...) at the HTTP layer.
- Parse and validate route input with pipes (`ParseIntPipe`, `ValidationPipe`), not by hand in handlers.
- Use guards for authorization, interceptors for cross-cutting response behaviour, and filters for error mapping.
- Keep the default singleton scope unless a provider needs per-request state. Request scope propagates to everything that injects it.
- In ESM projects (`"type": "module"`), relative imports need the emitted extension: `./cats.service.js`, even from a `.ts` file.
- Treat `forwardRef()` as a last resort; extract the shared provider into its own module first.
