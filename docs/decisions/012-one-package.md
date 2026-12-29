# 012: One package, named nest-dev-mcp

Status: accepted

- **The project was called nest-boost.** The npm scope `@nest-boost` belongs to someone else, and `@mgvdev/nest-boost` already uses the same command and config file name for a similar tool. `nest-mcp` was taken too.
- **One published package instead of six.** Users install only the CLI, and one unscoped package needs no npm organization. The workspace packages stay as they are, but private. `packages/cli` bundles their code and copies the skills, guidelines and docs index.
- **`packages/cli/test/package.test.ts` guards this:** no published file may import a workspace package.
