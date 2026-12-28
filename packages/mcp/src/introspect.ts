/**
 * Runs in a child process: `introspect.js <compiled entry> <export name>`.
 * Loads the user's application with the user's own NestJS and sends back a description of it.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IntrospectResult, ModuleInfo, RouteInfo, Snapshot } from './snapshot.js';

// Shapes and metadata keys shared by NestJS 10, 11 and 12. The fixtures verify them.
type Class = { name: string; prototype: object };
type Token = Class | string | symbol;
interface Wrapper {
  metatype?: unknown;
  instance?: unknown;
  /** Set for `useExisting`, with the target in `inject`. */
  isAlias?: boolean;
  inject?: Token[] | null;
}
interface NestModule {
  metatype: Class;
  isGlobal: boolean;
  imports: Set<NestModule>;
  controllers: Map<Token, { metatype: Class }>;
  providers: Map<Token, Wrapper>;
  exports: Set<Token>;
}
interface RouteTree {
  path: string;
  module?: Class;
  children?: (RouteTree | Class)[];
}
interface RouteArg {
  index: number;
  data?: unknown;
  pipes?: unknown[];
}

const PARAM_SOURCES: Record<string, string> = {
  3: 'body',
  4: 'query',
  5: 'param',
  6: 'headers',
  8: 'file',
  9: 'files',
  10: 'host',
  12: 'rawBody',
};
const INTERNAL_PROVIDERS = new Set(['ModuleRef', 'ApplicationConfig']);

const reflect = Reflect as unknown as {
  getMetadata(key: string, target: object, property?: string): unknown;
};

const tokenName = (token: Token): string =>
  typeof token === 'function' ? (token as Class).name : String(token);

/** Enhancers are given as classes or instances. */
const enhancerName = (value: unknown): string =>
  typeof value === 'function'
    ? value.name
    : ((value as object | null)?.constructor?.name ?? String(value));

const asArray = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

function joinPath(...parts: string[]): string {
  return `/${parts
    .flatMap((part) => part.split('/'))
    .filter(Boolean)
    .join('/')}`;
}

/** Prefixes declared with RouterModule.register(). */
function modulePrefixes(modules: NestModule[]): Map<Class, string> {
  const prefixes = new Map<Class, string>();
  const visit = (nodes: (RouteTree | Class)[], parent: string): void => {
    for (const node of nodes) {
      if (typeof node === 'function') {
        prefixes.set(node, parent);
        continue;
      }
      const { path, module, children } = node as RouteTree;
      const full = joinPath(parent, path);
      if (module) prefixes.set(module, full);
      visit(children ?? [], full);
    }
  };
  for (const module of modules) {
    if (module.metatype.name !== 'RouterModule') continue;
    for (const [token, wrapper] of module.providers) {
      if (String(token) === 'Symbol(ROUTES)') visit(wrapper.instance as RouteTree[], '');
    }
  }
  return prefixes;
}

/** Method names in declaration order, including inherited ones. */
function methodNames(controller: Class): string[] {
  const names = new Set<string>();
  for (
    let proto: object | null = controller.prototype;
    proto && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto)
  ) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      const value: unknown = Object.getOwnPropertyDescriptor(proto, name)?.value;
      if (name !== 'constructor' && typeof value === 'function') names.add(name);
    }
  }
  return [...names];
}

function describeParams(controller: Class, method: string): RouteInfo['params'] {
  const args = (reflect.getMetadata('__routeArguments__', controller, method) ?? {}) as Record<
    string,
    RouteArg
  >;
  const types = (reflect.getMetadata('design:paramtypes', controller.prototype, method) ??
    []) as unknown[];
  return Object.entries(args)
    .sort(([, a], [, b]) => a.index - b.index)
    .flatMap(([key, { index, data, pipes }]) => {
      const source = PARAM_SOURCES[key.split(':')[0] ?? ''];
      if (!source) return []; // @Req(), @Res(), custom decorators, ...
      const type = types[index];
      return [
        {
          in: source,
          ...(typeof data === 'string' && { name: data }),
          ...(typeof type === 'function' && { type: type.name }),
          ...(pipes?.length && { pipes: pipes.map(enhancerName) }),
        },
      ];
    });
}

function describeRoutes(modules: NestModule[], methods: Record<number, string>): RouteInfo[] {
  const prefixes = modulePrefixes(modules);
  const routes: RouteInfo[] = [];
  for (const module of modules) {
    for (const { metatype: controller } of module.controllers.values()) {
      const prototype = controller.prototype as Record<string, object>;
      for (const name of methodNames(controller)) {
        const handler = prototype[name];
        const paths = handler && reflect.getMetadata('path', handler);
        const method = handler && reflect.getMetadata('method', handler);
        if (!handler || paths === undefined || typeof method !== 'number') continue;

        const enhancers = (key: string): string[] =>
          [controller, handler].flatMap((target) =>
            asArray(reflect.getMetadata(key, target)).map(enhancerName),
          );
        const version = asArray(
          reflect.getMetadata('__version__', handler) ??
            reflect.getMetadata('__version__', controller),
        ).map(String);

        for (const base of asArray(reflect.getMetadata('path', controller) as string | string[])) {
          for (const path of asArray(paths as string | string[])) {
            routes.push({
              method: methods[method] ?? String(method),
              path: joinPath(prefixes.get(module.metatype) ?? '', base, path),
              ...(version.length > 0 && { version }),
              module: module.metatype.name,
              handler: `${controller.name}.${name}`,
              guards: enhancers('__guards__'),
              pipes: enhancers('__pipes__'),
              interceptors: enhancers('__interceptors__'),
              params: describeParams(controller, name),
            });
          }
        }
      }
    }
  }
  return routes;
}

const GLOBAL_TOKEN = /^APP_(GUARD|PIPE|INTERCEPTOR|FILTER)\b/;

function describeModule(module: NestModule): ModuleInfo {
  return {
    name: module.metatype.name,
    global: module.isGlobal,
    imports: [...module.imports]
      .map((m) => m.metatype.name)
      .filter((name) => name !== 'InternalCoreModule'),
    controllers: [...module.controllers.values()].map((c) => c.metatype.name),
    providers: [...module.providers.keys()]
      .filter((token) => token !== module.metatype && !INTERNAL_PROVIDERS.has(tokenName(token)))
      // Nest appends a random id to APP_* tokens.
      .map((token) => GLOBAL_TOKEN.exec(tokenName(token))?.[0] ?? tokenName(token)),
    exports: [...module.exports].map(tokenName),
  };
}

function globalName({ isAlias, inject, metatype, instance }: Wrapper): string {
  if (isAlias && inject?.[0]) return tokenName(inject[0]);
  return enhancerName(metatype ?? instance);
}

async function introspect(entry: string, exportName: string): Promise<Snapshot> {
  // Resolve from the application, so we use its copy of NestJS and not one of our own.
  const require = createRequire(entry);
  const load = (file: string) => import(pathToFileURL(file).href);
  const corePath = require.resolve('@nestjs/core');
  const core = await load(corePath);
  const common = await load(require.resolve('@nestjs/common'));

  const exported = await load(entry);
  const AppModule = exported[exportName] ?? exported.default?.[exportName];
  if (typeof AppModule !== 'function') {
    throw new Error(`${entry} does not export "${exportName}". Set mcp.exportName.`);
  }

  // NestJS 11 and 12 check that global enhancers have their method, e.g. canActivate. Preview mode
  // never constructs them, so a valid guard that defines it as an arrow property would be refused.
  // We list global enhancers from the module graph and do not need them applied.
  const { DependenciesScanner } = await load(join(dirname(corePath), 'scanner.js'));
  DependenciesScanner.prototype.applyApplicationProviders = () => {};

  // Preview mode builds the module graph without creating providers or running lifecycle hooks.
  const app = await core.NestFactory.createApplicationContext(AppModule, {
    preview: true,
    logger: false,
    abortOnError: false,
  });
  const all: NestModule[] = [...app.get(core.ModulesContainer).values()];
  const modules = all.filter((m) => m.metatype.name !== 'InternalCoreModule');

  return {
    nestVersion: String(require('@nestjs/core/package.json').version),
    routes: describeRoutes(modules, common.RequestMethod),
    globalEnhancers: modules.flatMap((m) =>
      [...m.providers].flatMap(([token, wrapper]) => {
        const kind = GLOBAL_TOKEN.exec(tokenName(token))?.[1];
        return kind ? [{ kind: kind.toLowerCase(), name: globalName(wrapper) }] : [];
      }),
    ),
    modules: modules.map(describeModule),
  };
}

const [entry = '', exportName = ''] = process.argv.slice(2);
introspect(entry, exportName)
  .then(
    (snapshot): IntrospectResult => ({ snapshot }),
    (error: unknown): IntrospectResult => ({
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    }),
  )
  // Exit explicitly: imported modules may hold open handles.
  .then((result) => process.send?.(result, () => process.exit(0)));
