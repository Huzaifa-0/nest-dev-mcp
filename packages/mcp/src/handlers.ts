import {
  asArray,
  type Class,
  methodNames,
  type NestModule,
  ownProviders,
  readable,
  reflect,
} from './nest.js';
import type { HandlerInfo } from './snapshot.js';

type Found = Pick<HandlerInfo, 'kind' | 'on' | 'options'>;
type Values = Record<string, unknown>;

/** Handlers declared on a method. Keys are the same for the NestJS 10, 11 and 12 packages. */
function onMethod(type: Class, method: object): Found[] {
  const read = (key: string, target: object = method) => reflect.getMetadata(key, target);
  const found: Found[] = [];

  // @nestjs/event-emitter
  for (const { event, options } of asArray(read('EVENT_LISTENER_METADATA') as Values | Values[])) {
    found.push({ kind: 'event', on: event, options });
  }

  // @nestjs/microservices
  const handlerType = read('microservices:handler_type');
  for (const pattern of asArray(read('microservices:pattern') as unknown[])) {
    found.push({ kind: handlerType === 2 ? 'event-pattern' : 'message-pattern', on: pattern });
  }

  // @nestjs/schedule
  const cron = read('SCHEDULE_CRON_OPTIONS') as Values | undefined;
  if (cron) {
    const { cronTime, ...options } = cron;
    // A Date runs once, at that time.
    found.push({ kind: 'cron', on: cronTime, options });
  }
  for (const kind of ['interval', 'timeout']) {
    const schedule = read(`SCHEDULE_${kind.toUpperCase()}_OPTIONS`) as Values | undefined;
    if (schedule) found.push({ kind, on: `${schedule.timeout} ms` });
  }

  // @nestjs/websockets
  if (read('websockets:message_mapping')) {
    const { namespace } = (read('websockets:gateway_options', type) ?? {}) as Values;
    const port = read('port', type);
    found.push({
      kind: 'websocket',
      on: read('message'),
      options: { ...(port ? { port } : {}), ...(namespace ? { namespace } : {}) },
    });
  }

  // @nestjs/bull and @nestjs/bullmq
  const job = read('bull:module_queue_process') as Values | undefined;
  if (job) {
    const { name: queue } = (read('bull:module_queue', type) ?? {}) as Values;
    const { name, ...options } = job;
    found.push({ kind: 'queue', on: { queue, ...(name ? { job: name } : {}) }, options });
  }
  const queueEvent = (read('bull:module_on_queue_event') ??
    read('bullmq:worker_events_metadata') ??
    read('bullmq:queue_events_metadata')) as Values | undefined;
  if (queueEvent) found.push({ kind: 'queue-event', on: queueEvent.eventName });

  return found;
}

/** Handlers declared on a class, with the method that runs. */
function onClass(type: Class): (Found & { method: string })[] {
  const read = (key: string) => reflect.getMetadata(key, type);
  const found: (Found & { method: string })[] = [];

  const processor = read('bullmq:processor_metadata') as Values | undefined;
  if (processor) {
    found.push({ kind: 'queue', on: { queue: processor.name }, method: 'process' });
  }
  // @nestjs/cqrs
  const cqrs = {
    command: '__commandHandler__',
    query: '__queryHandler__',
    'cqrs-event': '__eventsHandler__',
  };
  for (const [kind, key] of Object.entries(cqrs)) {
    const method = kind === 'cqrs-event' ? 'handle' : 'execute';
    for (const message of asArray(read(key) as Class | Class[])) {
      found.push({ kind, on: message.name, method });
    }
  }
  for (const method of asArray(read('__saga__') as string[])) {
    found.push({ kind: 'saga', on: 'event stream', method });
  }
  return found;
}

export function describeHandlers(module: NestModule): HandlerInfo[] {
  const classes = new Set([
    ...[...module.controllers.values()].map((c) => c.metatype),
    ...ownProviders(module).flatMap(([, { metatype, inject }]) =>
      typeof metatype === 'function' && !inject ? [metatype as unknown as Class] : [],
    ),
  ]);
  return [...classes].flatMap((type) => {
    const prototype = type.prototype as Record<string, object>;
    const found = [
      ...onClass(type),
      ...methodNames(type).flatMap((method) =>
        onMethod(type, prototype[method]!).map((handler) => ({ ...handler, method })),
      ),
    ];
    return found.map(({ kind, on, options, method }): HandlerInfo => {
      const details = readable(options) as object | null | undefined;
      return {
        kind,
        on: readable(on),
        module: module.metatype.name,
        handler: `${type.name}.${method}`,
        ...(details && Object.keys(details).length > 0 && { options: details }),
      };
    });
  });
}
