# @nest-boost/core

## 0.1.0

### Minor Changes

- d6ff132: Add `nest-boost doctor`. Leave authentication, schema validation and NestJS 12 testing to the official NestJS skills. Fix slow secret redaction on long log messages.
- 46f1456: Add `nest-boost install` and `nest-boost update` with the Claude Code adapter.
- 6b05168: Add `get_config`, and an opt-in, read-only `database_query` tool for PostgreSQL, MySQL, MariaDB, SQLite and MongoDB.
- 4597c07: Support Cursor, Codex, GitHub Copilot and Junie, and let plugins add agents with `registerAgent`.
- 27c1684: Add project rules: files in `.ai/rules` with a generated index, the `record_rule` tool, and a skill that infers conventions from existing code.
