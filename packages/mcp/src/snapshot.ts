export interface RouteInfo {
  method: string;
  path: string;
  version?: string[];
  module: string;
  handler: string;
  guards: string[];
  pipes: string[];
  interceptors: string[];
  params: { in: string; name?: string; type?: string; pipes?: string[] }[];
}

export interface ModuleInfo {
  name: string;
  global: boolean;
  imports: string[];
  controllers: string[];
  providers: string[];
  exports: string[];
}

export interface DependencyInfo {
  name: string;
  /** The module that provides it, or null when nothing visible to this module does. */
  from: string | null;
  /** Set for property injection. */
  property?: string;
  optional?: true;
  note?: string;
}

export interface ProviderInfo {
  name: string;
  module: string;
  kind: 'class' | 'controller' | 'value' | 'factory' | 'alias';
  /** The class behind `useClass`, or the target of `useExisting`. */
  implementation?: string;
  scope: string;
  exported: boolean;
  dependencies: DependencyInfo[];
}

export interface HandlerInfo {
  kind: string;
  /** What triggers it: an event name, a pattern, a queue, a schedule. */
  on: unknown;
  module: string;
  handler: string;
  options?: unknown;
}

export interface SchemaInfo {
  orm: 'typeorm' | 'mongoose' | 'drizzle';
  notes?: string[];
  error?: string;
  /** Tables or collections. */
  tables: { name: string; entity?: string; [detail: string]: unknown }[];
}

export interface Snapshot {
  nestVersion: string;
  routes: RouteInfo[];
  /** Registered with APP_GUARD and friends, so they apply to every route. */
  globalEnhancers: { kind: string; name: string }[];
  modules: ModuleInfo[];
  providers: ProviderInfo[];
  handlers: HandlerInfo[];
  schemas: SchemaInfo[];
}

export type IntrospectResult = { snapshot: Snapshot } | { error: string };
