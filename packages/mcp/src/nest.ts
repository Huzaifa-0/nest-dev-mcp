// Shared by everything that runs inside the introspection process.

// Shapes and metadata keys shared by NestJS 10, 11 and 12. The fixtures verify them.
export type Class = { name: string; prototype: object };
export type Token = Class | string | symbol;
export interface Wrapper {
  metatype?: unknown;
  scope?: number;
  instance?: unknown;
  /** Set for `useExisting`, with the target in `inject`. */
  isAlias?: boolean;
  inject?: unknown[] | null;
}
export interface NestModule {
  metatype: Class;
  isGlobal: boolean;
  imports: Set<NestModule>;
  controllers: Map<Token, { metatype: Class; scope?: number }>;
  providers: Map<Token, Wrapper>;
  exports: Set<Token>;
}
const INTERNAL_PROVIDERS = new Set(['ModuleRef', 'ApplicationConfig']);

export const reflect = Reflect as unknown as {
  getMetadata(key: string, target: object, property?: string): unknown;
};

export const tokenName = (token: Token): string =>
  typeof token === 'function' ? (token as Class).name : String(token);

/** Enhancers are given as classes or instances. */
export const enhancerName = (value: unknown): string =>
  typeof value === 'function'
    ? value.name
    : ((value as object | null)?.constructor?.name ?? String(value));

export const asArray = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** Method names in declaration order, including inherited ones. */
export function methodNames(controller: Class): string[] {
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

export const GLOBAL_TOKEN = /^APP_(GUARD|PIPE|INTERCEPTOR|FILTER)\b/;

/** The name to show for a provider. Nest appends a random id to APP_* tokens. */
export const providerName = (token: Token): string =>
  GLOBAL_TOKEN.exec(tokenName(token))?.[0] ?? tokenName(token);

/** Providers a module declares itself, without the ones Nest adds to every module. */
export const ownProviders = (module: NestModule): [Token, Wrapper][] =>
  [...module.providers].filter(
    ([token]) => token !== module.metatype && !INTERNAL_PROVIDERS.has(tokenName(token)),
  );

/** Copies a value from the app, replacing what cannot be sent to the parent process. */
export function readable<T>(value: T): T {
  const text = JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'bigint') return String(item);
    return typeof item === 'function' || typeof item === 'symbol' ? enhancerName(item) : item;
  }) as string | undefined;
  return text === undefined ? (undefined as T) : (JSON.parse(text) as T);
}
