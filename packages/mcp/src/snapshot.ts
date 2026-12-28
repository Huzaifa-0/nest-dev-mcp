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

export interface Snapshot {
  nestVersion: string;
  routes: RouteInfo[];
  /** Registered with APP_GUARD and friends, so they apply to every route. */
  globalEnhancers: { kind: string; name: string }[];
  modules: ModuleInfo[];
}

export type IntrospectResult = { snapshot: Snapshot } | { error: string };
