---
package: 'class-validator'
versionRange: '>=0.14.0 <1.0.0'
order: 33
---

## Validation

- DTOs are classes, not interfaces or types. Do not import them with `import type`: the class is needed at runtime.
- Keep the global `ValidationPipe` at `whitelist: true`, so unknown properties never reach a handler. Every DTO property needs a decorator, or it is stripped.
- A nested object needs both `@ValidateNested()` and `@Type(() => Child)`. For arrays, add `{ each: true }`.
- `@Body() items: ItemDto[]` is not validated. Use `new ParseArrayPipe({ items: ItemDto })`.
- `@IsOptional()` also accepts `null`. If only a missing value is allowed, use `@ValidateIf((_, value) => value !== undefined)`.
- Derive update DTOs with `PartialType`, `PickType` or `OmitType`. Import them from `@nestjs/swagger` or `@nestjs/graphql` if the project uses one, otherwise from `@nestjs/mapped-types`.
