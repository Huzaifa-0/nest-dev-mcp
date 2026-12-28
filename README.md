# nest-boost

Helps AI coding agents write better NestJS code. Inspired by [Laravel Boost](https://laravel.com/docs/boost).

**Status:** early development, not on npm yet. `install`, `update` and the first MCP tools work for Claude Code, Cursor, Codex, GitHub Copilot and Junie.

## What `install` writes

Your choices go in `nest-boost.json`. Each agent you select gets:

| Agent          | Guidelines  | Skills           | MCP server            |
| -------------- | ----------- | ---------------- | --------------------- |
| Claude Code    | `CLAUDE.md` | `.claude/skills` | `.mcp.json`           |
| Cursor         | `AGENTS.md` | `.agents/skills` | `.cursor/mcp.json`    |
| Codex          | `AGENTS.md` | `.agents/skills` | `.codex/config.toml`  |
| GitHub Copilot | `AGENTS.md` | `.agents/skills` | `.mcp.json`           |
| Junie          | `AGENTS.md` | `.agents/skills` | `.junie/mcp/mcp.json` |

- Guidelines go inside a `<nest-boost-guidelines>` block. The rest of the file stays yours.
- Claude Code uses `AGENTS.md` if you have that file and no `CLAUDE.md`. Junie uses `.junie/AGENTS.md` or `.junie/guidelines.md` if you already have one.
- Codex, Copilot and Junie load project MCP servers only in folders you have trusted.

For another agent, see [Adding an agent](docs/adding-an-agent.md).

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

| Tool                  | Returns                                                                           |
| --------------------- | --------------------------------------------------------------------------------- |
| `list_routes`         | Routes with their handler, guards, pipes, interceptors, parameters and version    |
| `list_modules`        | Modules with their imports, controllers, providers and exports                    |
| `inspect_provider`    | How a provider is wired, what uses it, and which dependencies cannot be resolved  |
| `list_event_handlers` | Events, message patterns, queues, cron jobs, WebSocket messages and CQRS handlers |
| `database_schema`     | Tables or collections defined with TypeORM, Mongoose or Prisma                    |
| `database_query`      | Rows from one read-only query. Off by default, see below                          |
| `get_config`          | Variable names in your `.env` files, and which are empty or missing               |
| `read_logs`           | Recent log entries, filtered by level or text                                     |
| `last_error`          | The latest error your app logged, with its stack                                  |

All except the log, query and config tools read your **compiled** app, so build it first (`nest build`, or `nest start --watch`). They look for the compiled `mcp.entry` in `dist/`. If yours is elsewhere, set `mcp.entry` to the `.js` file. Prisma schemas are read from the `.prisma` files and need no build.

The app's modules are loaded, but no provider is created, so nothing connects to a database or starts a job. Code at the top level of your files, and inside `forRoot()` calls, does run. See [decision 005](docs/decisions/005-safe-boot.md).

`database_schema` shows what your code defines, not what the database contains. With `forRootAsync()` it cannot see your TypeORM options, so it says that it assumed default naming. Mongoose schemas from `forFeatureAsync()` are listed as not read.

Anything set in `main.ts`, such as a global prefix or `useGlobalGuards()`, is not visible to `list_routes`.

### Letting the agent query your database

`database_query` sends rows from your database to your AI provider, so it does not exist until you turn it on in `nest-boost.json`:

```json
{ "mcp": { "database": { "urlEnv": "DATABASE_URL" } } }
```

`urlEnv` names the variable that holds the URL, in the environment or in `.env`. PostgreSQL, MySQL, MariaDB, SQLite and MongoDB are supported. Restart the MCP server after turning it on.

- Queries are read-only, stop after 5 to 10 seconds and return up to 100 rows.
- Only databases on this computer are allowed, unless you set `"allowRemote": true`. It never runs when `NODE_ENV` is `production`.
- Columns with names such as `password` or `token` are hidden, but an alias gets around that. Do not point it at real customer data.
- Use a database user that can only read. A privileged user can still call functions with side effects, such as ending other sessions.

`get_config` shows only names. Set `"configValues": true` under `mcp` to include values. Those with secret-looking names are hidden, but others may slip through.

See [decision 009](docs/decisions/009-live-data.md).

### Recording errors

`last_error` and `read_logs` need the nest-boost logger. Add it to `main.ts`:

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
