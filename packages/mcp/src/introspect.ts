/**
 * Runs in a child process: `introspect.js <compiled entry> <export name>`.
 * Loads the user's application with the user's own NestJS and sends back a description of it.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordDrizzle } from './drizzle.js';
import { describeHandlers } from './handlers.js';
import {
  asArray,
  type Class,
  enhancerName,
  GLOBAL_TOKEN,
  methodNames,
  type NestModule,
  ownProviders,
  providerName,
  reflect,
  tokenName,
  type Token,
  type Wrapper,
} from './nest.js';
import { describeProviders } from './providers.js';
import { describeSchemas } from './schemas.js';
import type { IntrospectResult, ModuleInfo, RouteInfo, Snapshot } from './snapshot.js';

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

function describeModule(module: NestModule): ModuleInfo {
  return {
    name: module.metatype.name,
    global: module.isGlobal,
    imports: [...module.imports]
      .map((m) => m.metatype.name)
      .filter((name) => name !== 'InternalCoreModule'),
    controllers: [...module.controllers.values()].map((c) => c.metatype.name),
    providers: ownProviders(module).map(([token]) => providerName(token)),
    exports: [...module.exports].map(tokenName),
  };
}

function globalName({ isAlias, inject, metatype, instance }: Wrapper): string {
  if (isAlias && inject?.[0]) return tokenName(inject[0] as Token);
  return enhancerName(metatype ?? instance);
}

const CAPTURE_MS = 15_000;

/**
 * Finds the root module. A main file calls NestFactory, which is replaced here: it hands over the
 * module and never answers, so nothing after that call runs and no server starts.
 */
async function loadRootModule(
  entry: string,
  exportName: string,
  factory: Record<string, unknown>,
  load: (file: string) => Promise<Record<string, unknown>>,
): Promise<unknown> {
  const text = readFileSync(entry, 'utf8');
  if (text.includes('Nest application successfully started')) {
    throw new Error(
      `${entry} has NestJS itself bundled into it, so it cannot be loaded safely. ` +
        'Keep node_modules external in your bundler, or build with tsc.',
    );
  }
  const methods = ['create', 'createMicroservice', 'createApplicationContext'];
  let timer: NodeJS.Timeout | undefined;
  const captured = new Promise<unknown>((resolve, reject) => {
    for (const method of methods) {
      factory[method] = (module: unknown) => {
        resolve(module);
        return new Promise(() => {});
      };
    }
    timer = setTimeout(
      () => reject(new Error(`${entry} did not create a Nest app within ${CAPTURE_MS / 1000} s.`)),
      CAPTURE_MS,
    );
  });
  const exported = load(entry).then((exports) => {
    const nested = exports.default as Record<string, unknown> | undefined;
    const module = exports[exportName] ?? nested?.[exportName];
    if (typeof module === 'function') return module;
    if (/\bNestFactory\b/.test(text)) return captured;
    throw new Error(`${entry} does not export "${exportName}". Set mcp.exportName.`);
  });
  try {
    return await Promise.race([captured, exported]);
  } finally {
    clearTimeout(timer);
    for (const method of methods) delete factory[method]; // Back to the class's own methods.
  }
}

async function introspect(entry: string, exportName: string): Promise<Snapshot> {
  // Resolve from the application, so we use its copy of NestJS and not one of our own.
  const require = createRequire(entry);
  const load = (file: string) => import(pathToFileURL(file).href);
  const corePath = require.resolve('@nestjs/core');
  const core = await load(corePath);
  const common = await load(require.resolve('@nestjs/common'));

  const describeDrizzle = await recordDrizzle(require, load);
  const AppModule = await loadRootModule(entry, exportName, core.NestFactory, load);

  // We only need the module graph. Two private steps after building it are skipped:
  // - Resolving dependencies. It fails on broken wiring, which is what inspect_provider explains.
  // - Applying global enhancers. NestJS 11 and 12 check that each has its method, e.g. canActivate,
  //   and preview mode never constructs them, so a guard using an arrow property would be refused.
  const { InstanceLoader } = await load(join(dirname(corePath), 'injector/instance-loader.js'));
  InstanceLoader.prototype.createInstancesOfDependencies = async () => {};
  const { DependenciesScanner } = await load(join(dirname(corePath), 'scanner.js'));
  DependenciesScanner.prototype.applyApplicationProviders = () => {};

  // Preview mode builds the module graph without creating providers or running lifecycle hooks.
  const app = await core.NestFactory.createApplicationContext(AppModule, {
    preview: true,
    logger: false,
    abortOnError: false,
  });
  const all: NestModule[] = [...app.container.getModules().values()];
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
    providers: modules.flatMap(describeProviders),
    handlers: modules.flatMap(describeHandlers),
    schemas: await describeSchemas(modules, require, describeDrizzle),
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
