---
package: '@nestjs/swagger'
versionRange: '^7.0.0 || ^8.0.0 || ^11.0.0 || ^12.0.0'
order: 65
---

## OpenAPI

- Import `PartialType`, `PickType` and `OmitType` from `@nestjs/swagger`, or the fields are missing from the document.
- If `nest-cli.json` lists the `@nestjs/swagger` plugin, do not add `@ApiProperty()` for what the types already say.
- Guards do not protect the Swagger pages. Do not serve them publicly in production.
