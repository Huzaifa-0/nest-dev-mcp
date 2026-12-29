---
name: nestjs-microservices
description: Connect NestJS services with @nestjs/microservices over TCP, Redis, NATS, RabbitMQ, Kafka or gRPC. Use when adding message or event handlers, calling another service, handling its errors and timeouts, running HTTP and messages in one app, or when messages never arrive.
metadata:
  package: '@nestjs/microservices'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Microservices

| Need                      | Sender                       | Handler                    |
| ------------------------- | ---------------------------- | -------------------------- |
| An answer                 | `client.send(pattern, data)` | `@MessagePattern(pattern)` |
| Only tell others about it | `client.emit(pattern, data)` | `@EventPattern(pattern)`   |

The pair must match. `send()` to an `@EventPattern()` handler fails with "no elements in sequence".

## The service

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { OrdersModule } from './orders/orders.module';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(OrdersModule, {
    transport: Transport.TCP,
    options: { host: '0.0.0.0', port: 4001 },
  });
  app.enableShutdownHooks();
  await app.listen();
}
void bootstrap();
```

```ts
// src/orders/orders.controller.ts
import { Controller, ParseIntPipe } from '@nestjs/common';
import { EventPattern, MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { OrdersService } from './orders.service';

@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @MessagePattern('orders.find')
  async find(@Payload('id', ParseIntPipe) id: number) {
    const order = await this.orders.find(id);
    if (!order) throw new RpcException({ code: 'ORDER_NOT_FOUND', message: `No order ${id}` });
    return order;
  }

  @EventPattern('payments.completed')
  async onPaid(@Payload() event: { orderId: number }) {
    await this.orders.markPaid(event.orderId);
  }
}
```

- The TCP default host is `localhost`. In a container, set `0.0.0.0`, or other containers cannot connect.
- Handlers only work in `controllers`. In a provider they are ignored, and the caller gets "There is no matching message handler".
- Only an `RpcException` reaches the caller with its content. Any other error, including `NotFoundException` and the one from `ValidationPipe`, arrives as "Internal server error". Give the pipe `exceptionFactory: (errors) => new RpcException(...)`.

## The caller

```ts
// src/gateway/orders.client.ts
import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';

export interface Order {
  id: number;
  total: number;
}

@Injectable()
export class OrdersClient {
  constructor(@Inject('ORDERS') private readonly client: ClientProxy) {}

  async find(id: number): Promise<Order> {
    try {
      return await firstValueFrom(
        this.client.send<Order>('orders.find', { id }).pipe(timeout(3000)),
      );
    } catch (error) {
      if (error instanceof TimeoutError) throw new GatewayTimeoutException();
      if ((error as { code?: string }).code === 'ORDER_NOT_FOUND') throw new NotFoundException();
      throw new BadGatewayException('Orders service failed', { cause: error });
    }
  }
}
```

Register the client where it is used, with the same transport and options as the service:

```ts
// src/gateway/gateway.module.ts
import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { OrdersClient } from './orders.client';

@Module({
  imports: [
    ClientsModule.register([
      { name: 'ORDERS', transport: Transport.TCP, options: { host: 'orders', port: 4001 } },
    ]),
  ],
  providers: [OrdersClient],
  exports: [OrdersClient],
})
export class GatewayModule {}
```

- `send()` does nothing until something subscribes, so `await client.send(...)` alone sends nothing. Use `firstValueFrom()`.
- Always set a `timeout()`. Without one, a call to a pattern on a broker that nobody handles can wait forever.
- The caught error is the plain object given to `RpcException`, not an `Error`. If it is not mapped, the HTTP client gets a 500.
- `emit()` sends right away, but failures are only visible to a subscriber. Use `await lastValueFrom(client.emit(...), { defaultValue: undefined })` when a lost event matters.

## HTTP and messages in one app

```ts
const app = await NestFactory.create(AppModule);
app.connectMicroservice<MicroserviceOptions>(options, { inheritAppConfig: true });
await app.startAllMicroservices();
await app.listen(3000);
```

Without `inheritAppConfig`, global guards, pipes, interceptors and filters do not run for messages, not even `APP_GUARD`. With it, call `app.useGlobal...()` before `connectMicroservice()`, and make sure those classes do not assume HTTP.

## Reliability

- Redis and plain NATS drop events when no service is listening. For events that must not be lost, use RabbitMQ or Kafka.
- RabbitMQ confirms messages on arrival by default. To confirm after the work, set `noAck: false` and call `channel.ack(message)` from `@Ctx() context: RmqContext`.
- Kafka and RabbitMQ can deliver twice. Make handlers safe to repeat.
- NestJS 12 needs `@nats-io/transport-node` in place of `nats`.

## Nothing arrives

`list_event_handlers` shows the patterns this app handles. Compare them with the sender: `'orders.find'` and `{ cmd: 'orders.find' }` are different patterns. Then check that both sides use the same transport, host, queue or topic.
