<div align="center">

# nest-dev-mcp

**Your AI agent knows NestJS. Now it can know your app.**

A development MCP server, guidelines and skills for Claude Code, Cursor, Codex, Gemini CLI, GitHub Copilot and Junie.

[![npm](https://img.shields.io/npm/v/nest-dev-mcp)](https://www.npmjs.com/package/nest-dev-mcp)
[![CI](https://github.com/Huzaifa-0/nest-dev-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/Huzaifa-0/nest-dev-mcp/actions/workflows/ci.yml)
![NestJS 10, 11 and 12](https://img.shields.io/badge/NestJS-10%20%7C%2011%20%7C%2012-E0234E?logo=nestjs&logoColor=white)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/LICENSE)

</div>

## Why

An agent reads your files one at a time. It has to guess which guard runs on a route, which module exports a provider, or why Nest can't resolve a dependency. It may also write code for a NestJS version you don't use.

nest-dev-mcp gives it the answers: how your app is really wired, what it logged, what your database looks like, and what the docs say for **your** version.

## Quick start

```sh
npm install --save-dev nest-dev-mcp
npx nest-dev-mcp install
npx nest-dev-mcp doctor
```

`install` asks which agents you use. `doctor` checks that everything works:

```text
ok    NestJS 12.7.6 is supported.
ok    nest-dev-mcp.json is valid. Agents: claude-code.
ok    Generated files are up to date.
ok    The MCP server starts.
ok    The app loads: 4 modules, 2 routes.
```

Restart your agent, approve the `nest-dev-mcp` server if it asks, and try:

> - Which routes have no guard?
> - Why can't Nest resolve the dependencies of OrdersService?
> - What was the last error, and what caused it?
> - How do I exclude a path from the global prefix in our NestJS version?
> - Does the database match our entities?
> - From now on, services never throw HTTP exceptions. Remember that for the team.

## What makes it different

- **It explains broken apps.** Nest refuses to start when a dependency is missing. This loads the app anyway and names the provider that cannot be found.
- **It doesn't start your app.** No provider is created, so nothing connects to a database or runs a job.
- **Docs for your version, offline.** The NestJS 10, 11 and 12 docs ship with the package.
- **Your team's rules stick.** Tell your agent about a convention once. It is saved in the repo, and every agent checks it before editing.
- **Careful with your data.** Database access is off by default, read-only, and limited to this computer. Secrets are hidden.
- **Monorepos included.** It reads every app of a Nest CLI monorepo, even when each is bundled into one file.
- **Your files stay yours.** It writes only inside its own marked block and never overwrites a skill you edited.

## MCP tools

| Tool                  | What the agent learns                                                                   |
| --------------------- | --------------------------------------------------------------------------------------- |
| `list_routes`         | Routes with their handler, guards, pipes, interceptors, parameters and version          |
| `list_modules`        | Modules with their imports, controllers, providers and exports                          |
| `inspect_provider`    | How a provider is wired, what uses it, and which dependencies cannot be resolved        |
| `list_event_handlers` | Events, message patterns, queues, cron jobs, WebSocket messages and CQRS handlers       |
| `database_schema`     | Tables defined with TypeORM, Mongoose, Prisma or Drizzle, or those in the real database |
| `database_query`      | Rows from one read-only query. Off by default                                           |
| `get_config`          | Variable names in your `.env` files, and which are empty or missing                     |
| `read_logs`           | Recent log entries, filtered by level or text                                           |
| `last_error`          | The latest error your app logged, with its stack                                        |
| `search_docs`         | Sections of the official NestJS docs for your installed version                         |
| `record_rule`         | Nothing: it saves a team convention to `.ai/rules`                                      |

The route, module, provider, handler and schema tools read your **compiled** app, so build it first (`nest build`, or `nest start --watch`). They look for the compiled `mcp.entry` in `dist/`. If yours is elsewhere, set `mcp.entry` to the `.js` file.

Good to know:

- Code at the top level of your files, and inside `forRoot()` calls, does run. See [decision 005](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/docs/decisions/005-safe-boot.md).
- Anything set in `main.ts`, such as a global prefix or `useGlobalGuards()`, is not visible to `list_routes`.
- `database_schema` shows what your code defines. To let agents also see the real tables, turn on [database access](#letting-the-agent-query-your-database). With `forRootAsync()` it cannot see your TypeORM options, so it says that it assumed default naming.

### Searching the docs

`search_docs` works offline: the docs for NestJS 10, 11 and 12 ship with the package. It matches keywords, not meaning, so "limit requests per minute" can miss the page on rate limiting. The agent can ask for another version, for example before an upgrade. See [decision 010](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/docs/decisions/010-docs-search.md).

### Letting the agent query your database

`database_query` sends rows from your database to your AI provider, so it does not exist until you turn it on in `nest-dev-mcp.json`:

```json
{ "mcp": { "database": { "urlEnv": "DATABASE_URL" } } }
```

`urlEnv` names the variable that holds the URL, in the environment or in `.env`. PostgreSQL, MySQL, MariaDB, SQLite and MongoDB are supported. Restart the MCP server after turning it on.

- Queries are read-only, stop after 5 to 10 seconds and return up to 100 rows.
- Only databases on this computer are allowed, unless you set `"allowRemote": true`. It never runs when `NODE_ENV` is `production`.
- Columns with names such as `password` or `token` are hidden, but an alias gets around that. Do not point it at real customer data.
- Use a database user that can only read. A privileged user can still call functions with side effects, such as ending other sessions.

`get_config` shows only names. Set `"configValues": true` under `mcp` to include values. Those with secret-looking names are hidden, but others may slip through.

See [decision 009](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/docs/decisions/009-live-data.md).

### Recording errors

`last_error` and `read_logs` need the nest-dev-mcp logger. Add it to `main.ts`:

```ts
const logger =
  process.env.NODE_ENV === 'production'
    ? undefined
    : new (await import('nest-dev-mcp/logger')).DevMcpLogger();
const app = await NestFactory.create(AppModule, { logger });
```

It prints like Nest's default logger and also writes to `.nest-dev-mcp/`, which ignores itself in git. Common secret formats are redacted, but treat the file as sensitive.

### Monorepos

The apps in `nest-cli.json` are found automatically. Agents choose one with `project`, and the default project is used otherwise. For another build tool or output folder, list the compiled main files:

```json
{
  "mcp": { "projects": { "api": "dist/apps/api/main.js", "worker": "dist/apps/worker/main.js" } }
}
```

- Code in `main.ts` runs up to `NestFactory.create()`, and nothing after it.
- Packages from `node_modules` must stay outside the bundle, which is the default of `nest build`.
- If each app has its own `package.json`, install nest-dev-mcp in the app's folder instead.

## Guidelines and skills

You get only what matches your installed versions:

| Area                      | Covered                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------ |
| NestJS 10, 11 and 12      | Request pipeline, guards, security, debugging, upgrading, testing on 10 and 11       |
| APIs                      | Swagger, GraphQL with `@nestjs/graphql` 12 to 14                                     |
| Real time and services    | WebSocket gateways, microservices                                                    |
| Background work           | BullMQ queues, scheduled jobs, in-process events                                     |
| Databases                 | TypeORM 0.3 and 1, Prisma 5 to 7, Drizzle, Mongoose with `@nestjs/mongoose` 10 to 12 |
| Caching, health checks    | `@nestjs/cache-manager` 3 and 12, `@nestjs/terminus` 11 and 12                       |
| Validation, configuration | class-validator, `@nestjs/config` 3, 4 and 12                                        |
| Authentication            | `@nestjs/jwt`, `@nestjs/passport`, `@nestjs/authentication`, `@nestjs/authorization` |

Run `npx nest-dev-mcp update` after upgrading dependencies. To replace a built-in, add a file with the same path under `.ai/guidelines/` or `.ai/skills/`.

On NestJS 12, add the [official skills](https://github.com/nestjs/agent-skills) as well: `npx @nestjs/skills add --agent all`. They cover testing, schema validation, authentication and authorization in more depth, and the two work side by side.

## Project rules

Conventions of your team live in `.ai/rules/*.md`, each with the files it applies to:

```md
---
paths:
  - src/**/*.service.ts
---

# Transactions

Services open transactions, repositories never do.
```

`.ai/rules/index.md` lists them, and the generated guidelines tell agents to check it before editing. Ways to add a rule:

- Tell your agent about a convention. It saves it with `record_rule`. Recording the same title again adds to that file and removes nothing.
- Ask it to infer your conventions. A skill has it study the code and record only what you confirm.
- Write the file yourself, then run `nest-dev-mcp update` to refresh the index.

Set `"rules": false` in `nest-dev-mcp.json` to turn this off.

## Supported agents

| Agent          | Guidelines  | Skills           | MCP server              |
| -------------- | ----------- | ---------------- | ----------------------- |
| Claude Code    | `CLAUDE.md` | `.claude/skills` | `.mcp.json`             |
| Cursor         | `AGENTS.md` | `.agents/skills` | `.cursor/mcp.json`      |
| Codex          | `AGENTS.md` | `.agents/skills` | `.codex/config.toml`    |
| Gemini CLI     | `GEMINI.md` | `.agents/skills` | `.gemini/settings.json` |
| GitHub Copilot | `AGENTS.md` | `.agents/skills` | `.mcp.json`             |
| Junie          | `AGENTS.md` | `.agents/skills` | `.junie/mcp/mcp.json`   |

- Guidelines go inside a `<nest-dev-mcp-guidelines>` block. The rest of the file stays yours.
- If you have an `AGENTS.md` that Claude Code already reads, it is used instead of `CLAUDE.md`. Junie uses `.junie/AGENTS.md` or `.junie/guidelines.md` if you already have one.
- Gemini CLI gets `AGENTS.md` instead if your settings or `GEMINI.md` already point to it.
- Codex, Copilot, Gemini CLI and Junie load project MCP servers only in folders you have trusted.

For another agent, see [Adding an agent](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/docs/adding-an-agent.md).

## Security

nest-dev-mcp runs on your computer with your permissions, for development only.

- The MCP server uses stdio and opens no port. It loads your compiled app, so its top-level code runs.
- It sends nothing by itself, but what a tool returns goes to your agent's AI provider. Database rows and `.env` values are off until you turn them on.
- Logs and database rows can contain text written by others, including text meant to mislead an agent. Review what an agent does after reading them, and keep its permission prompts on.
- Rules in `.ai/rules` and plugins in `nest-dev-mcp.json` steer agents or run code. Review changes to them like code.

## Development

Requires Node 20.12+ and pnpm.

```sh
pnpm install
pnpm build   # tests run the built CLI
pnpm test
pnpm lint
pnpm typecheck
```

To update the NestJS docs, change the commit in `packages/docs-index/src/refresh.ts`, run `pnpm --filter @nest-dev-mcp/docs-index refresh`, then the tests.

The project brief is in [CLAUDE.md](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/CLAUDE.md), design decisions in [docs/decisions](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/docs/decisions).

## Credits

Inspired by [Laravel Boost](https://laravel.com/docs/boost). A community project, not affiliated with the NestJS team.

## License

[MIT](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/LICENSE). The bundled NestJS documentation is © Kamil Myśliwiec, also [MIT](https://github.com/Huzaifa-0/nest-dev-mcp/blob/main/packages/docs-index/data/LICENSE).
