// Providers of every kind, resolvable and not, plus one handler of every kind.
const { decorate, method, params, property } = require('./decorate.cjs');

module.exports = (load) => {
  const { Controller, Inject, Injectable, Module, Optional, Scope, forwardRef } =
    load('@nestjs/common');
  const { ModuleRef, REQUEST } = load('@nestjs/core');
  const { OnEvent } = load('@nestjs/event-emitter');
  const { Cron, Interval, Timeout } = load('@nestjs/schedule');
  const { EventPattern, MessagePattern } = load('@nestjs/microservices');
  const { SubscribeMessage, WebSocketGateway } = load('@nestjs/websockets');
  const { CommandHandler, EventsHandler, QueryHandler, Saga } = load('@nestjs/cqrs');
  const bull = load('@nestjs/bull');
  const bullmq = load('@nestjs/bullmq');

  const mustNotRun = () => {
    throw new Error('factories must not run');
  };

  class Shared {}
  decorate(Shared, Injectable());
  class Hidden {}
  decorate(Hidden, Injectable());
  class SharedModule {}
  decorate(SharedModule, Module({ providers: [Shared, Hidden], exports: [Shared] }));
  class ReExportModule {}
  decorate(ReExportModule, Module({ imports: [SharedModule], exports: [SharedModule] }));
  class PrivateModule {}
  decorate(PrivateModule, Module({ imports: [SharedModule] }));

  class Orders {}
  decorate(Orders, Injectable({ scope: Scope.REQUEST }));
  params(
    Orders,
    [Shared],
    [Hidden],
    [Object, Inject('CONFIG')],
    [Object, Inject(forwardRef(() => Shared))],
    [Object, Optional(), Inject('MISSING')],
    [undefined],
    [ModuleRef],
    [Object, Inject(REQUEST)],
  );
  property(Orders, 'cache', Object, Inject('CACHE'));

  class OrdersController {}
  params(OrdersController, [Orders]);

  class Jobs {
    created() {}
    nightly() {}
    poll() {}
    once() {}
    sum() {}
    paid() {}
    plain() {}
  }
  method(Jobs, 'created', OnEvent('order.created', { async: true }), OnEvent('order.updated'));
  method(Jobs, 'nightly', Cron('0 0 * * *', { name: 'nightly' }));
  method(Jobs, 'poll', Interval(5000));
  method(Jobs, 'once', Timeout(10));
  decorate(Jobs, Injectable());
  class RpcController {
    sum() {}
    paid() {}
  }
  method(RpcController, 'sum', MessagePattern({ cmd: 'sum' }));
  method(RpcController, 'paid', EventPattern('order.paid'));
  decorate(RpcController, Controller());
  decorate(OrdersController, Controller('orders'));

  class ChatGateway {
    message() {}
  }
  method(ChatGateway, 'message', SubscribeMessage('chat'));
  decorate(ChatGateway, WebSocketGateway(81, { namespace: 'room' }));

  class Mails {
    process() {}
    failed() {}
  }
  method(Mails, 'failed', bullmq.OnWorkerEvent('failed'));
  decorate(Mails, bullmq.Processor('mail'));
  class OldMails {
    send() {}
  }
  method(OldMails, 'send', bull.Process({ name: 'send', concurrency: 2 }));
  decorate(OldMails, bull.Processor('old-mail'));

  class CreateOrder {}
  class GetOrder {}
  class OrderCreated {}
  class CreateOrderHandler {
    execute() {}
  }
  decorate(CreateOrderHandler, CommandHandler(CreateOrder));
  class GetOrderHandler {
    execute() {}
  }
  decorate(GetOrderHandler, QueryHandler(GetOrder));
  class OrderCreatedHandler {
    handle() {}
  }
  decorate(OrderCreatedHandler, EventsHandler(OrderCreated));
  class OrderSagas {
    ship() {}
  }
  Saga()(OrderSagas.prototype, 'ship');

  class AppModule {}
  decorate(
    AppModule,
    Module({
      imports: [ReExportModule, PrivateModule],
      controllers: [OrdersController, RpcController],
      providers: [
        Orders,
        { provide: 'CONFIG', useValue: { password: 'hunter2' } },
        {
          provide: 'CACHE',
          useFactory: mustNotRun,
          inject: [Shared, { token: 'NOPE', optional: true }],
        },
        { provide: 'ALIAS', useExisting: Orders },
        { provide: 'SWAPPED', useClass: Jobs },
        ChatGateway,
        Mails,
        OldMails,
        CreateOrderHandler,
        GetOrderHandler,
        OrderCreatedHandler,
        OrderSagas,
      ],
    }),
  );
  return AppModule;
};
