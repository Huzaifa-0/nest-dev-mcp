# nest-dev-mcp — Project Brief for Claude Code

> Drop this file in the repo root as `CLAUDE.md`. It is the source of truth for scope, architecture and build order.

## 1. Mission

Build **nest-dev-mcp**, an open-source dev tool for NestJS, inspired by Laravel Boost. It helps AI coding agents (Claude Code, Cursor, Codex, GitHub Copilot, Gemini CLI, Junie) write better NestJS code by giving them:

1. **Guidelines**: always-loaded conventions, written into `CLAUDE.md` / `AGENTS.md` etc.
2. **Skills**: on-demand `SKILL.md` modules, installed based on the project's dependencies.
3. **An MCP server** (stdio) that introspects the *running app structure* (routes, modules, providers, logs, DB schema).
4. **Project rules**: team conventions stored in `.ai/rules/`, recorded via an MCP tool.
5. **Docs search**: semantic search over NestJS (and ecosystem) docs, filtered by installed versions.

Reference (how Laravel does it): https://laravel.com/php/docs/boost

## 2. Principles

- Dev-only. Never ship to production bundles. Installed as a `devDependency`.
- Idempotent generation. Re-running `install` / `update` never destroys user-written content.
- Small core, pluggable edges (agents, ORMs, HTTP platforms, test frameworks are adapters).
- Safe by default: DB queries are read-only, secrets are redacted, side effects on boot are controllable.
- TypeScript strict, ESM-compatible output, Node >= 20, NestJS 10, 11 and 12 supported.

## 3. Repo layout (pnpm monorepo)

```
nest-dev-mcp/
├─ CLAUDE.md
├─ pnpm-workspace.yaml
├─ packages/
│  ├─ core/                  # @nest-dev-mcp/core: shared types, config, file writers, resource discovery
│  ├─ cli/                   # nest-dev-mcp, the only published package (bundles the others): `nest-dev-mcp install|update|mcp|doctor`
│  ├─ mcp/                   # @nest-dev-mcp/mcp: MCP server + tools
│  ├─ agents/                # @nest-dev-mcp/agents: Claude Code, Cursor, Codex, Copilot, Gemini CLI, Junie adapters
│  ├─ resources/             # guidelines/*.md, skills/*/SKILL.md (content, versioned)
│  └─ docs-index/            # builds + ships the searchable docs index
├─ examples/
│  └─ basic-nest-app/        # fixture app used by e2e tests
└─ .github/workflows/
```

## 4. Core concepts and contracts

### 4.1 Config file: `nest-dev-mcp.json` (project root)

```json
{
  "agents": ["claude-code", "cursor"],
  "guidelines": true,
  "skills": true,
  "rules": true,
  "mcp": { "entry": "src/app.module.ts", "exportName": "AppModule", "sideEffects": "safe" }
}
```

### 4.2 Agent adapter interface

```ts
export interface Agent {
  id: string;                         // 'claude-code'
  displayName: string;
  detect(projectRoot: string): boolean;
  supportsGuidelines?(projectRoot: string): GuidelinesTarget;  // e.g. { file: 'CLAUDE.md' }
  supportsMcp?(): McpTarget;                // e.g. { file: '.mcp.json', format: 'json' }
  supportsSkills?(): SkillsTarget;          // e.g. { dir: '.claude/skills' }
}
```

Third parties add agents with `registerAgent(agent)`, from a plugin listed under `plugins` in `nest-dev-mcp.json`. See `docs/adding-an-agent.md`.

### 4.3 Managed marker block

Only write between markers, preserve everything else in the file:

```
<nest-dev-mcp-guidelines>
... generated ...
</nest-dev-mcp-guidelines>
```

### 4.4 Third-party package hook

A dependency opts in via its own `package.json`:

```json
{ "nest-dev-mcp": { "guidelines": "boost/guidelines", "skills": "boost/skills" } }
```

`install` / `update` scan `node_modules` for this field and offer to publish.

### 4.5 Resource format

- Guidelines: Markdown with frontmatter `{ package, versionRange, order }`. Version differences go in separate files. See `docs/decisions/006-content.md`.
- Skills: `skills/<name>/SKILL.md` with required frontmatter `name` and `description`, per the Agent Skills spec.
- Rules: `.ai/rules/*.md` with frontmatter `paths: [globs]`, plus a generated `.ai/rules/index.md` mapping globs to files.
- User overrides: a file at `.ai/guidelines/**` or `.ai/skills/<name>/SKILL.md` replaces the built-in with the same path or name.

## 5. CLI commands

| Command | Behavior |
|---|---|
| `nest-dev-mcp install` | Interactive (use `@clack/prompts`): detect agents, pick features, write config, guidelines, skills, `.mcp.json`. |
| `nest-dev-mcp update` | Re-resolve versions from `package.json` / lockfile, refresh managed blocks and skills. `--no-discover` skips third-party scan. |
| `nest-dev-mcp mcp` | Start the MCP stdio server (this is what agents launch). |
| `nest-dev-mcp doctor` | Validate config, entry module, MCP boot, and report problems. |

Wire `update` to the `postinstall` / `prepare` script optionally.

## 6. MCP server design

- Use `@modelcontextprotocol/server` (SDK v2) over stdio. See `docs/decisions/004-mcp-server-base.md`.
- Boot the user's app with `NestFactory.createApplicationContext(AppModule, { logger: false })`. No HTTP listener.
- Introspect with `DiscoveryService`, `ModulesContainer`, `Reflector`, `MetadataScanner`.
- Boot safety: `sideEffects: "safe"` boots in Nest's `preview` mode, which creates no providers. See `docs/decisions/005-safe-boot.md`.

### Tools (v1 scope)

| Tool | Purpose |
|---|---|
| `list_routes` | Controllers, methods, paths, guards/pipes/interceptors, DTO metadata |
| `list_modules` | Module graph: imports, providers, controllers, exports |
| `inspect_provider` | Token, scope, injected dependencies |
| `list_event_handlers` | `@OnEvent`, `@MessagePattern`, queue processors |
| `get_config` | `ConfigService` values with secrets redacted |
| `database_schema` | Via ORM adapter |
| `database_query` | Via ORM adapter, read-only by default, opt-in to write |
| `last_error` / `read_logs` | From ring-buffer log sink (see below) |
| `search_docs` | Semantic search, filtered by installed `@nestjs/*` versions |
| `record_rule` | Params: `glob`, `title`, `note`. Writes rule file and updates `index.md` |

### Log sink

Ship `DevMcpLogger` (implements `LoggerService`) that tees to `.nest-dev-mcp/logs.ndjson` with rotation. `install` adds a snippet to `main.ts` (opt-in) for `app.useLogger(...)`.

## 7. Docs search

- `docs-index` package builds chunks from the official NestJS docs repo plus selected ecosystem docs, each tagged with `package` and `versionRange`.
- Embeddings stored in a static file (SQLite with a vector extension, or a flat JSON/Parquet index) shipped with the package or downloaded on first use.
- v1 ships BM25 keyword search over the NestJS docs only. Embeddings and ecosystem docs come later. See `docs/decisions/010-docs-search.md`.

## 8. Build order (milestones)

**M0 — Scaffold**
- pnpm monorepo, TypeScript strict, tsup builds, Vitest, ESLint + Prettier, changesets, GitHub Actions CI (lint, test, build on Node 20/22).

**M1 — Core + CLI skeleton**
- Config loader/validator (zod), marker-block writer with tests (create, update, preserve user content, idempotency), `install` and `update` for the **Claude Code** adapter only (`CLAUDE.md`, `.mcp.json`, `.claude/skills`).

**M2 — MCP server MVP**
- stdio server, boot of the example app, tools: `list_routes`, `list_modules`, `last_error`. E2E test using the MCP SDK client against `examples/basic-nest-app`.

**M3 — Content**
- Guidelines and skills for: NestJS core, testing (Jest), TypeORM, Prisma, Mongoose, validation (class-validator), config, and auth/guards. Version-aware selection from `package.json`.

**M4 — More agents**
- Cursor, Codex, Copilot, Junie adapters; public `registerAgent` API; docs for authors.

**M5 — DB adapters + remaining tools**
- TypeORM, Prisma, Mongoose adapters; `database_schema`, `database_query`, `inspect_provider`, `list_event_handlers`, `get_config`, `read_logs`.

**M6 — Rules + docs search**
- `record_rule`, `.ai/rules/index.md` generator, infer-conventions skill, docs index builder and `search_docs`.

**M7 — Release**
- README, docs site, `doctor`, security review, v0.1.0 on npm, announcement.

## 9. Testing requirements

- Unit tests for every writer/parser. Snapshot tests for generated files.
- Fixture apps for Express and Fastify, and one per ORM.
- Idempotency test: run `install` twice, expect a zero diff.
- MCP e2e tests per tool. No tool ships without one.

## 10. Conventions for you (Claude Code)

- Work milestone by milestone. Finish and test one before starting the next.
- Before writing code for a milestone, propose a short plan and list the files you will create.
- Keep PRs small and commits conventional (`feat:`, `fix:`, `chore:`).
- Never write outside the managed marker blocks of user files.
- Do not add runtime dependencies without stating why. Prefer the Node standard library.
- Verify Nest APIs against the installed `@nestjs/*` version (docs: https://docs.nestjs.com) instead of assuming.
- When unsure about a design decision, record it in `docs/decisions/NNN-title.md` and ask me.

## 11. First task

Start with **M0 and M1**:

1. Scaffold the monorepo per section 3 (only `core`, `cli`, `agents`, `resources` and `examples/basic-nest-app` for now).
2. Implement the marker-block writer in `core` with full tests.
3. Implement `nest-dev-mcp install` for the Claude Code adapter, producing `CLAUDE.md` (managed block), `.mcp.json` and `.claude/skills/`.
4. Report back with the file tree, test results, and a proposed plan for M2.
