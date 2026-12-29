# 001: MCP launch command

Status: proposed

`.mcp.json` runs `node node_modules/nest-dev-mcp/dist/index.js mcp`.

- `npx nest-dev-mcp` can fetch an unrelated `nest-dev-mcp` package from npm when the local install is missing. That name is currently unclaimed.
- `npx` on Windows needs a `cmd /c` wrapper, which would break a `.mcp.json` shared with macOS and Linux.

The path assumes the CLI is a direct devDependency of the project. In a workspace that hoists it elsewhere, edit the entry: an existing `nest-dev-mcp` server is never overwritten.
