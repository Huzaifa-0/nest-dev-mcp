// One application for every NestJS version. Decorators are applied by hand so no build is needed.
module.exports = (common, core) => {
  const decorate = (target, ...decorators) => (Reflect.decorate(decorators, target), target);
  const handler = (cls, name, params, ...decorators) => {
    Reflect.defineMetadata(
      'design:paramtypes',
      params.map(([type]) => type),
      cls.prototype,
      name,
    );
    params.forEach(([, decorator], index) => decorator(cls.prototype, name, index));
    const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, name);
    Reflect.decorate(decorators, cls.prototype, name, descriptor);
  };
  const { Controller, Get, Post, Body, Param, Req, Module, UseGuards, Injectable } = common;

  console.log('noise on stdout must not reach the MCP client');

  class CreateCatDto {}
  class ApiKeyGuard {
    canActivate() {}
  }
  class RolesGuard {
    canActivate = () => true; // Exists on instances only.
  }
  decorate(ApiKeyGuard, Injectable());
  decorate(RolesGuard, Injectable());

  class LogFilter {
    catch() {}
  }
  decorate(LogFilter, common.Catch());

  class Dangerous {
    constructor() {
      throw new Error('providers must not be created');
    }
  }
  decorate(Dangerous, Injectable());

  class BaseController {
    health() {}
  }
  handler(BaseController, 'health', [], Get('health'));

  class CatsController extends BaseController {
    findOne() {}
    create() {}
    helper() {}
  }
  handler(
    CatsController,
    'findOne',
    [
      [Number, Param('id', common.ParseIntPipe)],
      [Object, Req()],
    ],
    Get([':id', 'by-id/:id']),
  );
  handler(CatsController, 'create', [[CreateCatDto, Body()]], Post(), UseGuards(ApiKeyGuard));
  decorate(CatsController, Controller({ path: 'cats', version: '1' }));

  class CatsModule {}
  decorate(
    CatsModule,
    Module({
      controllers: [CatsController],
      providers: [
        Dangerous,
        {
          provide: 'DB',
          useFactory: () => {
            throw new Error('factories must not run');
          },
        },
        { provide: core.APP_GUARD, useClass: RolesGuard },
        LogFilter,
        { provide: core.APP_FILTER, useExisting: LogFilter },
        {
          provide: core.APP_INTERCEPTOR,
          useFactory: () => {
            throw new Error('factories must not run');
          },
        },
      ],
      exports: ['DB'],
    }),
  );

  class AppModule {}
  const routes = [{ path: 'admin', children: [{ path: 'v', module: CatsModule }] }];
  decorate(AppModule, Module({ imports: [CatsModule, core.RouterModule.register(routes)] }));
  return AppModule;
};
