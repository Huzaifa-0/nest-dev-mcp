import {
  type Class,
  type NestModule,
  ownProviders,
  providerName,
  reflect,
  type Token,
  tokenName,
  type Wrapper,
} from './nest.js';
import type { DependencyInfo, ProviderInfo } from './snapshot.js';

const SCOPES = ['singleton', 'transient', 'request'];

/** Finds the module that provides a token, by the same rules as Nest's injector. */
function findHost(module: NestModule, token: Token): NestModule | undefined {
  if (module.providers.has(token)) return module;
  const seen = new Set<NestModule>();
  const search = (from: NestModule, reExportedOnly: boolean): NestModule | undefined => {
    for (const imported of from.imports) {
      if (seen.has(imported) || (reExportedOnly && !from.exports.has(imported.metatype))) continue;
      seen.add(imported);
      if (imported.exports.has(token) && imported.providers.has(token)) return imported;
      const found = search(imported, true);
      if (found) return found;
    }
    return undefined;
  };
  return search(module, false);
}

function describeDependency(
  module: NestModule,
  raw: unknown,
  extra: Partial<DependencyInfo>,
): DependencyInfo {
  const token = (
    raw && typeof raw === 'object' && 'forwardRef' in raw
      ? (raw as { forwardRef: () => unknown }).forwardRef()
      : raw
  ) as Token | undefined;
  if (token === undefined || token === null) {
    const note =
      'The type is undefined at runtime. Look for a circular import or a missing @Inject().';
    return { name: 'undefined', from: null, ...extra, note };
  }
  const name = providerName(token);
  // Nest supplies INQUIRER itself, without a provider.
  const host = name === 'INQUIRER' ? 'NestJS' : findHost(module, token)?.metatype.name;
  return { name, from: host === 'InternalCoreModule' ? 'NestJS' : (host ?? null), ...extra };
}

function classDependencies(module: NestModule, type: Class): DependencyInfo[] {
  const list = <T>(key: string) => (reflect.getMetadata(key, type) ?? []) as T[];
  const types = reflect.getMetadata('design:paramtypes', type) as unknown[] | undefined;
  // Without compiler metadata only the parameter count is known.
  const params = Array.from(
    types ?? { length: (type as unknown as { length: number }).length },
  ) as unknown[];
  for (const { index, param } of list<{ index: number; param: unknown }>('self:paramtypes')) {
    params[index] = param;
  }
  const optionalParams = new Set(list<number>('optional:paramtypes'));
  const optionalProperties = new Set(list<string>('optional:properties_metadata'));
  return [
    ...Array.from(params, (param, index) =>
      describeDependency(module, param, optionalParams.has(index) ? { optional: true } : {}),
    ),
    ...list<{ key: string; type: unknown }>('self:properties_metadata').map((item) =>
      describeDependency(module, item.type, {
        property: item.key,
        ...(optionalProperties.has(item.key) && { optional: true }),
      }),
    ),
  ];
}

function factoryDependency(module: NestModule, item: unknown): DependencyInfo {
  if (item && typeof item === 'object' && 'token' in item) {
    const { token, optional } = item as { token: unknown; optional?: boolean };
    return describeDependency(module, token, optional ? { optional: true } : {});
  }
  return describeDependency(module, item, {});
}

function describeProvider(module: NestModule, token: Token, wrapper: Wrapper): ProviderInfo {
  const { metatype, inject, isAlias, scope } = wrapper;
  const info = {
    name: providerName(token),
    module: module.metatype.name,
    scope: SCOPES[scope ?? 0] ?? String(scope),
    exported: module.exports.has(token),
  };
  if (inject) {
    const dependencies = inject.map((item) => factoryDependency(module, item));
    return isAlias
      ? { ...info, kind: 'alias', implementation: tokenName(inject[0] as Token), dependencies }
      : { ...info, kind: 'factory', dependencies };
  }
  if (typeof metatype !== 'function') return { ...info, kind: 'value', dependencies: [] };
  return {
    ...info,
    kind: 'class',
    ...(metatype !== token && { implementation: metatype.name }),
    dependencies: classDependencies(module, metatype as unknown as Class),
  };
}

export function describeProviders(module: NestModule): ProviderInfo[] {
  return [
    ...ownProviders(module).map(([token, wrapper]) => describeProvider(module, token, wrapper)),
    ...[...module.controllers.values()].map(({ metatype, scope }): ProviderInfo => ({
      name: metatype.name,
      module: module.metatype.name,
      kind: 'controller',
      scope: SCOPES[scope ?? 0] ?? String(scope),
      exported: false,
      dependencies: classDependencies(module, metatype),
    })),
  ];
}
