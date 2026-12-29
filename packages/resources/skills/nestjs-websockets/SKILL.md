---
name: nestjs-websockets
description: Build real-time features with NestJS gateways and socket.io. Use when adding a gateway, rooms or broadcasts, authenticating sockets, validating messages, scaling to several instances, or when clients cannot connect or get no answer.
metadata:
  package: '@nestjs/websockets'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# WebSocket gateways

These samples use `@nestjs/platform-socket.io`. A project with `@nestjs/platform-ws` has no rooms, namespaces or acknowledgements, and calls `app.useWebSocketAdapter(new WsAdapter(app))` in `main.ts`.

## A gateway

```ts
// src/chat/send-message.dto.ts
import { IsString, Length } from 'class-validator';

export class SendMessageDto {
  @IsString()
  @Length(1, 50)
  room!: string;

  @IsString()
  @Length(1, 2000)
  text!: string;
}
```

```ts
// src/chat/chat.gateway.ts
import { UsePipes, ValidationPipe } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { ChatService } from './chat.service';
import { SendMessageDto } from './send-message.dto';

@WebSocketGateway({ namespace: 'chat', cors: { origin: ['https://app.example.com'] } })
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    exceptionFactory: (errors) =>
      new WsException(errors.flatMap((error) => Object.values(error.constraints ?? {})).join(', ')),
  }),
)
export class ChatGateway implements OnGatewayInit {
  @WebSocketServer()
  private readonly server!: Namespace;

  constructor(private readonly chat: ChatService) {}

  afterInit(server: Namespace) {
    server.use((socket, next) => {
      this.chat.authenticate(socket.handshake.auth.token).then(
        (userId) => {
          socket.data.userId = userId;
          next();
        },
        () => next(new Error('Unauthorized')),
      );
    });
  }

  @SubscribeMessage('join')
  async join(@ConnectedSocket() socket: Socket, @MessageBody('room') room: string) {
    if (!(await this.chat.canJoin(socket.data.userId, room))) throw new WsException('Forbidden');
    await socket.join(room);
    return { joined: room };
  }

  @SubscribeMessage('message')
  message(@ConnectedSocket() socket: Socket, @MessageBody() { room, text }: SendMessageDto) {
    if (!socket.rooms.has(room)) throw new WsException('Join the room first');
    this.server.to(room).emit('message', { from: socket.data.userId, text });
  }
}
```

- Add the gateway to `providers`. In `controllers` it does nothing.
- With `namespace`, `@WebSocketServer()` is a `Namespace`. Without it, a `Server`.
- To send from other code, inject the gateway or a service it shares. Do not create a second gateway for the same namespace.

## Authentication

- Check the token in `server.use()`, as above. The client then gets `connect_error` and never connects.
- Do not rely on an async `handleConnection()`. Nest does not wait for it, so messages can arrive before it disconnects the client.
- Guards run for each message, not for the connection. In a guard, use `context.switchToWs().getClient()`.
- **On NestJS 10 and 11, global guards, pipes and interceptors do not run for gateways, not even those registered with `APP_GUARD`.** Put `@UseGuards()` and `@UsePipes()` on the gateway class. That works in every version.
- The token is checked once. Disconnect the socket when the session ends or the token expires.
- Browsers cannot set headers for WebSockets. Send the token as `io(url, { auth: { token } })`, not in the URL, where it ends up in logs.

## Answers and errors

- A returned value answers the callback of `socket.emit('join', data, callback)`. Return `{ event, data }` to send an event instead.
- A thrown error arrives as an `exception` event, not in the callback. Clients need `socket.on('exception', ...)`.
- Only `WsException` shows its message. Others, including the default error of `ValidationPipe`, become "Internal server error".
- Global filters do not apply to gateways in any version. Use `@UseFilters()` on the class.

## Common problems

- **CORS error or no connection:** `app.enableCors()` does not cover gateways. Set `cors` in the decorator. Also check the namespace in the client: `io('https://api.example.com/chat')`.
- **Works locally, fails behind a load balancer:** turn on sticky sessions, or use `transports: ['websocket']` in the client.
- **Some users miss messages with several instances:** rooms exist per process. Add `@socket.io/redis-adapter` through a class that extends `IoAdapter`.
- **Request-scoped providers:** gateways support them from NestJS 12. Before that, keep everything a gateway injects a singleton.

`list_event_handlers` shows the messages each gateway handles.
