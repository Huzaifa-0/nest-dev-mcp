---
name: nestjs-debugging
description: Find the cause of a problem in a NestJS app with the nest-dev-mcp tools. Use for "Nest can't resolve dependencies", 404 or 403 on a route, a job or event that never runs, a missing table or column, or an error the user pastes or describes.
metadata:
  package: '@nestjs/core'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Debugging a NestJS app

Look at how the app is really wired before changing code. The tools read the build output, so rebuild first if a result has a `warning`.

## Start here

| Symptom                                       | First tool                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| An error happened, details unclear            | `last_error`, then `read_logs` for what led to it                                                |
| `Nest can't resolve dependencies of X (?, …)` | `inspect_provider` with `X`                                                                      |
| 404                                           | `list_routes` with part of the path                                                              |
| 401 or 403                                    | `list_routes`: read `guards` and `globalEnhancers`                                               |
| Event, message, job or cron never runs        | `list_event_handlers`                                                                            |
| Wrong instance, or state is not shared        | `list_modules`: is the provider listed in more than one module?                                  |
| `relation does not exist`, unknown column     | `database_schema`, and again with `live: true` if available. A difference is a missing migration |
| `undefined` configuration                     | `get_config`: read `missing` and `empty`                                                         |

If a tool is not available, find the same facts in the source files.

## Unresolved dependencies

In the answer of `inspect_provider`, a dependency with `"from": null` is the cause. Find its provider with a second `inspect_provider` call:

- **It exists in another module and `exported` is false:** export it there, and import that module where it is needed.
- **It exists and is exported:** the module of `X` does not import that module.
- **It does not exist:** add it to `providers`. For a repository, model or queue, add the matching `forFeature()` or `registerQueue()`.
- **The name is `undefined`:** a circular import between two files. Move the shared part to a third file. `forwardRef()` is the last resort.

Do not fix it by listing the provider in a second module. That creates another instance.

## Routes

- Not listed: the controller is missing from `controllers`, or its module is not imported.
- Listed but 404: check `version`, and `main.ts` for a global prefix, which `list_routes` cannot see.
- A different handler answers: an earlier route such as `/users/:id` matches `/users/me`. Declare the fixed path first.

## Handlers that never run

- Not listed: the class is not in any `providers`.
- Listed: check that the name or pattern is exactly what the sender uses, and that `EventEmitterModule`, `ScheduleModule` or the queue is registered with `forRoot()`.
- `@Cron()`, `@Interval()` and `@Timeout()` need a singleton provider. Request scope, also through a dependency, stops them, and Nest logs a warning.

## Finish

Say what the cause was and which result shows it. After the fix, rebuild and call the same tool again.
