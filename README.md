# nest-boost

Helps AI coding agents write better NestJS code. Inspired by [Laravel Boost](https://laravel.com/docs/boost).

**Status:** early development, not on npm yet. `install`, `update` and the first MCP tools work for Claude Code.

## What `install` writes

| File                             | Content                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `nest-boost.json`                | Your choices                                                                           |
| `CLAUDE.md`                      | Guidelines, inside a `<nest-boost-guidelines>` block. The rest of the file stays yours |
| `.claude/skills/<name>/SKILL.md` | Skills matching your dependencies                                                      |
| `.mcp.json`                      | The `nest-boost` server entry                                                          |

`nest-boost update` refreshes these after dependency upgrades. To replace a built-in, add a file with the same path under `.ai/guidelines/` or `.ai/skills/`.

Supports NestJS 10, 11 and 12.

## Guidelines and skills

You get only what matches your installed versions:

| Area           | Packages                                                                             |
| -------------- | ------------------------------------------------------------------------------------ |
| NestJS         | Core 10, 11 and 12, testing, guards                                                  |
| Databases      | TypeORM 0.3 and 1, Prisma 5 to 7, Mongoose with `@nestjs/mongoose` 10 to 12          |
| Validation     | class-validator, and schemas such as Zod on NestJS 12                                |
| Configuration  | `@nestjs/config` 3, 4 and 12                                                         |
| Authentication | `@nestjs/jwt`, `@nestjs/passport`, `@nestjs/authentication`, `@nestjs/authorization` |

## MCP tools

| Tool           | Returns                                                                        |
| -------------- | ------------------------------------------------------------------------------ |
| `list_routes`  | Routes with their handler, guards, pipes, interceptors, parameters and version |
| `list_modules` | Modules with their imports, controllers, providers and exports                 |
| `last_error`   | The latest error your app logged, with its stack                               |

The first two read your **compiled** app, so build it first (`nest build`, or `nest start --watch`). They look for the compiled `mcp.entry` in `dist/`. If yours is elsewhere, set `mcp.entry` to the `.js` file.

The app's modules are loaded, but no provider is created, so nothing connects to a database or starts a job. Code at the top level of your files, and inside `forRoot()` calls, does run. See [decision 005](docs/decisions/005-safe-boot.md).

Anything set in `main.ts`, such as a global prefix or `useGlobalGuards()`, is not visible to `list_routes`.

### Recording errors

`last_error` needs the nest-boost logger. Add it to `main.ts`:

```ts
const logger =
  process.env.NODE_ENV === 'production'
    ? undefined
    : new (await import('@nest-boost/cli/logger')).NestBoostLogger();
const app = await NestFactory.create(AppModule, { logger });
```

It prints like Nest's default logger and also writes to `.nest-boost/`, which ignores itself in git. Common secret formats are redacted, but treat the file as sensitive.

## Development

Requires Node 20.12+ and pnpm.

```sh
pnpm install
pnpm build   # tests run the built CLI
pnpm test
pnpm lint
pnpm typecheck
```

The project brief is in [CLAUDE.md](CLAUDE.md), design decisions in [docs/decisions](docs/decisions).

## License

[MIT](LICENSE)
