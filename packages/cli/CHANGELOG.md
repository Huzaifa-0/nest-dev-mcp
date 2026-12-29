# nest-dev-mcp

## 0.3.0

### Minor Changes

- ea1633f: Ten new skills: request pipeline, GraphQL, microservices, WebSockets, caching, scheduling, events, security, health checks and upgrading. The guards skill now warns that global guards do not run for WebSocket gateways before NestJS 12.

## 0.2.0

### Minor Changes

- 3fe7b73: `database_schema` shows Drizzle tables, and with `live` the tables the database really has. `live` needs database access turned on.
- 14d60ab: Support Gemini CLI.
- 3fe7b73: Support Nest CLI monorepos: tools take a `project`, and bundled apps are read through their main file. Apps of other build tools can be listed in `mcp.projects`.
- New skills and guidelines for Drizzle, BullMQ and Swagger, and a debugging skill that uses the MCP tools.

## 0.1.0

First release.

- `install`, `update` and `doctor` for Claude Code, Cursor, Codex, GitHub Copilot and Junie.
- MCP tools: `list_routes`, `list_modules`, `inspect_provider`, `list_event_handlers`, `database_schema`, `database_query` (opt-in), `get_config`, `read_logs`, `last_error`, `search_docs` and `record_rule`.
- Guidelines and skills for NestJS 10, 11 and 12, chosen by your installed packages.
- Project rules in `.ai/rules`.
