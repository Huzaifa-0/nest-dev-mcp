---
name: nestjs-authorization
description: Write permission checks as policies with @nestjs/authorization. Use when deciding who may call a route or access a record, or when a route unexpectedly answers 403.
metadata:
  package: '@nestjs/authorization'
  versionRange: '^1.0.0'
---

# @nestjs/authorization

A policy is a class whose methods answer "may this user do this?". Only a literal `true` allows.

```ts
// src/orders/order.policy.ts
import { Policy } from '@nestjs/authorization';

export interface User {
  id: string;
  roles: string[];
}

export interface Order {
  id: string;
  userId: string;
}

@Policy()
export class OrderPolicy {
  // `null` is a guest. Abilities used in @Can() must accept it.
  export(user: User | null) {
    return !!user?.roles.includes('staff');
  }

  view(user: User, order: Order) {
    return order.userId === user.id || user.roles.includes('staff');
  }
}
```

```ts
// src/orders/orders.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { type Order, OrderPolicy, type User } from './order.policy';

@Injectable()
export class OrdersService {
  private readonly orders: Order[] = [];

  constructor(private readonly authorization: AuthorizationService) {}

  async findOne(user: User, id: string): Promise<Order> {
    const order = this.orders.find((o) => o.id === id);
    if (!order) throw new NotFoundException();
    await this.authorization.authorize(OrderPolicy, 'view', user, order);
    return order;
  }
}
```

```ts
// src/orders/orders.controller.ts
import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { OrderPolicy, type User } from './order.policy';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get('export')
  @Can(OrderPolicy, 'export')
  export() {
    return 'csv';
  }

  @Get(':id')
  @Can.Anyone() // The service checks the record.
  findOne(@CurrentUser() user: User, @Param('id') id: string) {
    return this.orders.findOne(user, id);
  }
}
```

Add the policy to its feature module's `providers`. Import `AuthorizationModule.forRoot()` in the root module, after `AuthenticationModule`.

## Notes

- A 403 on a new route usually means it declares no check. The startup log lists such handlers.
- `can()` returns a boolean, `authorize()` throws.
- Policies are singletons: keep no request state in them.
- Unit test a policy by constructing it and calling its methods. No testing module is needed.
