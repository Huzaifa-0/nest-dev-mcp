---
name: nestjs-events
description: Decouple modules with in-process events using @nestjs/event-emitter. Use when emitting or listening to domain events, when a listener does not run, runs too early or hides its errors, or when deciding between events, a queue and a direct call.
metadata:
  package: '@nestjs/event-emitter'
  versionRange: '^2.0.0 || ^3.0.0 || ^12.0.0'
---

# In-process events

| The other work                               | Use                                    |
| -------------------------------------------- | -------------------------------------- |
| Must succeed together with this one          | A direct call, in the same transaction |
| May be lost if the process stops             | An event                               |
| Must happen, may happen later, needs retries | A queue such as BullMQ                 |
| Happens in another service                   | A message broker                       |

## Emit and listen

```ts
// src/orders/order-created.event.ts
export class OrderCreatedEvent {
  static readonly eventName = 'order.created';

  constructor(readonly orderId: number) {}
}
```

```ts
// src/orders/orders.service.ts
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OrderCreatedEvent } from './order-created.event';
import { OrdersRepository } from './orders.repository';

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly events: EventEmitter2,
  ) {}

  async create(total: number): Promise<number> {
    const id = await this.orders.insert(total);
    this.events.emit(OrderCreatedEvent.eventName, new OrderCreatedEvent(id));
    return id;
  }
}
```

```ts
// src/mail/order-mail.listener.ts
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { OrderCreatedEvent } from '../orders/order-created.event';

@Injectable()
export class OrderMailListener {
  private readonly logger = new Logger(OrderMailListener.name);

  @OnEvent(OrderCreatedEvent.eventName)
  async sendConfirmation(event: OrderCreatedEvent): Promise<void> {
    this.logger.log(`Confirmation for order ${event.orderId}`);
  }
}
```

Call `EventEmitterModule.forRoot()` once, in the root module. `EventEmitter2` can then be injected everywhere. Listeners go in `providers`.

- Emit after the database transaction commits. Otherwise a listener may not see the row, or acts on a change that is rolled back.
- Send ids and facts, not entities that listeners could change.

## What `emit()` does and does not do

- It calls the listeners right away, in the same process. The part of a listener before its first `await` delays the caller.
- It does not wait for async listeners. `emitAsync()` does.
- Nest logs errors thrown by a listener and hides them from the caller, also with `emitAsync()`. If the caller has to know, set `@OnEvent(name, { suppressErrors: false })` and use `emitAsync()`.
- Nothing is saved. Events of a stopped process are gone, and other instances do not get them.

## A listener does not run

- `list_event_handlers` shows every listener and its event name. If it is missing there, the class is not in `providers`.
- The event was emitted too early. Listeners are attached in `onApplicationBootstrap`, so events from constructors and `onModuleInit()` are lost. Emit later, or first await `waitUntilReady()` of `EventEmitterReadinessWatcher`.
- Wildcards such as `order.*` need `EventEmitterModule.forRoot({ wildcard: true })`. `*` matches one part of the name, `**` matches any number.
- In tests, `compile()` alone attaches nothing. Call `await app.init()`, or `await moduleRef.init()`.
