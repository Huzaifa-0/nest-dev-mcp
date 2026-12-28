---
name: nestjs-validation
description: Validate request data in NestJS with class-validator DTOs and ValidationPipe. Use when creating or changing DTOs, validating nested objects, arrays or query parameters, or when invalid input gets through.
metadata:
  package: 'class-validator'
  versionRange: '>=0.14.0 <1.0.0'
---

# Validation with class-validator

## Global pipe

```ts
// src/main.ts
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
```

`forbidNonWhitelisted: true` rejects unknown properties instead of removing them. E2E tests do not run `main.ts`: apply the same pipe there, or register it with `APP_PIPE`.

## DTOs

```ts
// src/orders/create-order.dto.ts
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class OrderItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @IsPositive()
  quantity!: number;
}

export class CreateOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
```

```ts
// src/orders/list-orders.query.ts
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListOrdersQuery {
  // Query values arrive as strings.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit = 20;
}
```

Do not use `@Type(() => Boolean)` for query strings: `Boolean('false')` is `true`. Use `ParseBoolPipe` on the parameter, or a `@Transform()`.

## When invalid input gets through

1. The parameter type is an interface, a generic, an array or a union. Nest needs one concrete class.
2. The DTO was imported with `import type`.
3. No `ValidationPipe` is bound, or a test does not bind it.
4. A nested property lacks `@Type()` or `@ValidateNested()`.
5. The value was `null` on an `@IsOptional()` property.
