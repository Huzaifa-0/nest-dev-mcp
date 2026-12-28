---
name: nestjs-schema-validation
description: Validate request data in NestJS 12 with Zod, Valibot or ArkType schemas through StandardSchemaValidationPipe. Use when the project validates with schemas instead of class-validator DTOs.
metadata:
  package: '@nestjs/common'
  versionRange: '^12.0.0'
---

# Schema validation

Use this only if the project already has a schema library such as Zod, or the user asks for it. Projects with class-validator DTOs should keep them.

```ts
// src/users/create-user.dto.ts
import { z } from 'zod';

export const createUserSchema = z.object({
  email: z.email(),
  displayName: z.string().max(50).optional(),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
```

```ts
// src/users/users.controller.ts
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { type CreateUserDto, createUserSchema } from './create-user.dto';

@Controller('users')
export class UsersController {
  @Post()
  create(@Body({ schema: createUserSchema }) user: CreateUserDto) {
    return user;
  }

  @Get(':id')
  findOne(@Param('id', { schema: z.coerce.number().int().positive() }) id: number) {
    return id;
  }
}
```

Bind the pipe once, with `app.useGlobalPipes(new StandardSchemaValidationPipe())` or `APP_PIPE`. Without it, `schema` is only metadata and nothing is validated.

- Only parameters that declare a `schema` are validated. A bare `@Body()` passes through unchecked.
- The handler receives the schema's output, so defaults and coercions apply.
- `z.object()` drops unknown keys. Use `z.strictObject()` to reject them.
- Parameters from `createParamDecorator()` are skipped unless the pipe has `validateCustomDecorators: true`.
- `ValidationPipe` and this pipe can both be bound while a project moves from one to the other.
