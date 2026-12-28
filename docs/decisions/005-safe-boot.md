# 005: Safe boot

Status: accepted, differs from the brief

The brief suggested overriding known risky providers: queue consumers, schedulers, microservice listeners. Such a list is never complete. `safe` mode uses NestJS `preview: true` instead, which builds the module graph but creates no providers and runs no lifecycle hooks. The e2e tests check this on NestJS 10, 11 and 12 with a provider and a factory that throw when used.

The app is loaded in a child process, so its console output cannot corrupt the protocol and a crash cannot stop the server. The result is cached until the build output changes.

Two private NestJS steps are skipped. The fixtures cover both on every version.

- `DependenciesScanner.applyApplicationProviders`: NestJS 11 and 12 use it to check global guards and similar, which rejects valid ones that preview mode has not constructed.
- `InstanceLoader.createInstancesOfDependencies`: preview mode still resolves dependencies here, so an app with broken wiring would fail to load. Explaining that is the purpose of `inspect_provider`.

## Limits

- Loading the app still runs top-level code, `forRoot()` calls and similar.
- Providers have no instances. `get_config` and the database tools in M5 need another approach.
- Nothing from `main.ts` is visible, such as a global prefix.
- A bundled build (webpack) has no separate module file to load.
