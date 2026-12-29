# 013: Monorepos, Drizzle and the real schema

Status: accepted

## Monorepos

- **The main file is loaded, with `NestFactory` replaced.** `nest build` bundles each app of a monorepo into one `main.js` (webpack, or Rspack on NestJS 12), so no file exports the root module. The replaced `NestFactory.create()` hands over the module and never answers. Nothing after that call runs, so no server starts. Code in `main.ts` before the call does run.
- **A bundle that contains NestJS itself is refused.** Its `NestFactory` could not be replaced, so loading it would start the app.
- **Apps come from `nest-cli.json`.** `mcp.projects` lists compiled main files for other build tools and custom output folders. In a workspace where each app has its own `package.json`, install nest-dev-mcp in the app's folder.

## Drizzle

- **Tables are recorded as they are created.** They are plain exports that Nest never sees, and a bundle has no schema file to read. `super()` looks up the parent class at call time, so inserting a class between `PgTable` and its parent sees every table. Tested on Drizzle 0.45 (CommonJS and ESM) and 1.0 rc.
- **PostgreSQL, MySQL and SQLite only.** The other dialects are rare, and each adds loading time.

## The real schema

- **`database_schema` with `live: true`, not a new tool.** Agents compare the two sources, so they belong together. It runs fixed catalog queries through the same checks and read-only connection as `database_query`, and needs the same opt-in.
- **Constraints are shown as SQL text.** Databases describe them that way, and it covers cases a structure would lose, such as partial indexes.
- **MongoDB fields come from 20 documents per collection.** Only names and types are returned, never values.
