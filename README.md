# nest-boost

Helps AI coding agents write better NestJS code. Inspired by [Laravel Boost](https://laravel.com/docs/boost).

**Status:** early development, not on npm yet. `install` and `update` work for Claude Code. The MCP server is not implemented yet.

## What `install` writes

| File                             | Content                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `nest-boost.json`                | Your choices                                                                           |
| `CLAUDE.md`                      | Guidelines, inside a `<nest-boost-guidelines>` block. The rest of the file stays yours |
| `.claude/skills/<name>/SKILL.md` | Skills matching your dependencies                                                      |
| `.mcp.json`                      | The `nest-boost` server entry                                                          |

`nest-boost update` refreshes these after dependency upgrades. To replace a built-in, add a file with the same path under `.ai/guidelines/` or `.ai/skills/`.

Supports NestJS 10, 11 and 12.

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
