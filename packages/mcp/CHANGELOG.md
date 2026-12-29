# @nest-boost/mcp

## 0.1.0

### Minor Changes

- ace1461: Add `search_docs`: offline search in the official NestJS docs for the installed major version.
- d6ff132: Add `nest-boost doctor`. Leave authentication, schema validation and NestJS 12 testing to the official NestJS skills. Fix slow secret redaction on long log messages.
- 6b05168: Add `get_config`, and an opt-in, read-only `database_query` tool for PostgreSQL, MySQL, MariaDB, SQLite and MongoDB.
- 2eee5f3: Add the MCP server with `list_routes`, `list_modules` and `last_error`, and a logger that records errors for it.
- 2274a38: Add the `inspect_provider`, `list_event_handlers`, `database_schema` and `read_logs` tools. Apps with unresolved dependencies can now be inspected.
- 27c1684: Add project rules: files in `.ai/rules` with a generated index, the `record_rule` tool, and a skill that infers conventions from existing code.

### Patch Changes

- Updated dependencies [ace1461]
- Updated dependencies [d6ff132]
- Updated dependencies [46f1456]
- Updated dependencies [6b05168]
- Updated dependencies [4597c07]
- Updated dependencies [27c1684]
  - @nest-boost/docs-index@0.1.0
  - @nest-boost/core@0.1.0
