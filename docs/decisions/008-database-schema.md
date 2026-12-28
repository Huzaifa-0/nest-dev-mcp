# 008: Reading database schemas

Status: accepted, differs from the brief

- **From code, without connecting.** `database_schema` answers "what does this app define". It can differ from the real database while migrations are pending, and the tool says so.
- **TypeORM** builds its own metadata from the entity classes, which applies the app's naming strategy and driver types. Options from `forRootAsync()` are created by user code that we do not run, so the result notes that defaults were assumed.
- **Mongoose** models are built by the factories `@nestjs/mongoose` creates for `forFeature()`, on a connection that is never opened. `forFeatureAsync()` would run user code, so those models are listed as not read.
- **Prisma** schema files are returned as they are: compact, and familiar to agents. The `datasource` block is left out because it can hold credentials.
- **No adapter packages.** The brief planned `adapter-typeorm`, `adapter-prisma` and `adapter-mongoose`. Each turned out to be one function that uses the app's own ORM, so separate packages would only add installation steps. Split them if third parties need to add ORMs.

## Known limits

- With several TypeORM data sources, the options of the first are used for all entities.
- An `EntitySchema` is found only through the `entities` option, not through `forFeature()` alone.
- `prisma.config.ts` is searched for a literal `schema: '...'`. Computed paths are not followed.
