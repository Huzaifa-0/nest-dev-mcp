---
name: nestjs-swagger
description: Document a NestJS API with @nestjs/swagger. Use when setting up Swagger, documenting DTOs, responses or authentication, or when the generated document is empty or wrong.
metadata:
  package: '@nestjs/swagger'
  versionRange: '^7.0.0 || ^8.0.0 || ^11.0.0 || ^12.0.0'
---

# OpenAPI with @nestjs/swagger

## Setup

In `main.ts`, after versioning, global prefix and pipes:

```ts
if (process.env.NODE_ENV !== 'production') {
  const config = new DocumentBuilder().setTitle('Shop').setVersion('1.0').addBearerAuth().build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}
```

Guards do not run for these pages, not even global ones. Leave them out of production, or protect them with middleware.

The JSON document is at `/docs-json`.

## Let the plugin write the decorators

```json
{
  "compilerOptions": {
    "plugins": [
      {
        "name": "@nestjs/swagger",
        "options": { "classValidatorShim": true, "introspectComments": true }
      }
    ]
  }
}
```

With this in `nest-cli.json`, properties of classes in `*.dto.ts` and `*.entity.ts` files need no `@ApiProperty()`. Types, optional marks, defaults and comments are read from the code. Check whether the project has the plugin before adding decorators by hand.

The plugin runs in `nest build` and `nest start`. Jest needs [its own setup](https://docs.nestjs.com/openapi/cli-plugin).

## DTOs and responses

```ts
// src/cats/cat.dto.ts
import { ApiProperty, PartialType } from '@nestjs/swagger';

export class CreateCatDto {
  @ApiProperty({ example: 'Tom' })
  name!: string;

  @ApiProperty({ type: [String], required: false })
  tags?: string[];
}

export class UpdateCatDto extends PartialType(CreateCatDto) {}

export class CatDto extends CreateCatDto {
  @ApiProperty()
  id!: number;
}
```

```ts
// src/cats/cats.controller.ts
import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { CatDto, CreateCatDto } from './cat.dto';

@ApiBearerAuth()
@Controller('cats')
export class CatsController {
  private readonly cats: CatDto[] = [];

  @Get(':id')
  @ApiOkResponse({ type: CatDto })
  @ApiNotFoundResponse({ description: 'No cat has this id' })
  findOne(@Param('id', ParseIntPipe) id: number): CatDto {
    const cat = this.cats.find((c) => c.id === id);
    if (!cat) throw new NotFoundException();
    return cat;
  }

  @Post()
  @ApiCreatedResponse({ type: CatDto })
  create(@Body() dto: CreateCatDto): CatDto {
    const cat = { ...dto, id: this.cats.length + 1 };
    this.cats.push(cat);
    return cat;
  }
}
```

- `@ApiBearerAuth()` only documents. A guard still has to check the token.
- Enums: `@ApiProperty({ enum: Role, enumName: 'Role' })`. Without `enumName`, the values are repeated everywhere.
- Unions: `oneOf` with `getSchemaPath(Cat)`, and `@ApiExtraModels(Cat)` on the controller, or the schema is missing.

## Common problems

- **Empty body or response schema:** the DTO is an interface or a type, or it is imported with `import type`. Use a class and a normal import.
- **Fields missing after `PartialType`:** it was imported from `@nestjs/mapped-types`. Use the one from `@nestjs/swagger`.
- **`A circular dependency has been detected`:** give the type as a function, `type: () => Cat`.
