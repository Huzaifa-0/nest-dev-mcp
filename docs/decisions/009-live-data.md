# 009: `database_query` and `get_config`

Status: accepted

Both tools send real data to an AI provider, which the tools so far do not. Neither exists for the agent until the user turns it on in `nest-dev-mcp.json`.

## `database_query`

```json
{ "mcp": { "database": { "urlEnv": "DATABASE_URL" } } }
```

- **Off by default.** Without `mcp.database` the tool is not registered.
- **Its own connection**, opened per query with the URL in that variable (environment first, then `.env`) and the driver the project has installed. The app is not started, so no job or listener runs. The file names the variable and never holds the URL.
- **Read-only, enforced by the database.** Checking SQL text alone is easy to bypass.

| Database   | Enforcement                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| PostgreSQL | One statement per call, inside `BEGIN READ ONLY`                                                                   |
| MySQL      | One statement per call, inside `START TRANSACTION READ ONLY`                                                       |
| SQLite     | File opened read-only                                                                                              |
| MongoDB    | No equivalent exists. Only `find` and `aggregate`, without `$out`, `$merge`, `$where`, `$function`, `$accumulator` |

- **A statement check closes what read-only mode leaves open.** Only statements such as `SELECT`, `WITH`, `SHOW` and `EXPLAIN` are accepted. PostgreSQL's `COPY ... TO PROGRAM` runs a shell command even in a read-only transaction. For MySQL, `OUTFILE`, `DUMPFILE` and executable `/*! */` comments are refused.
- **The checked host is the one used.** PostgreSQL URLs can name another host in `?host=`, so that is checked too and the connection is opened from separate fields. A MongoDB replica set can lead to other computers, so only the first host is contacted, directly.
- **Limits:** 5 seconds, 100 rows, long values shortened.
- **Local databases only**, unless `"allowRemote": true`. Refused when `NODE_ENV` is `production`.
- **Redaction:** columns with names such as `password`, `token` or `secret` are hidden. An alias or expression can get around this.
- **No write mode in v1.** The brief allows one as an opt-in. An agent that needs to write can propose a migration or a script, which the user can review.

What remains: a read-only transaction does not stop every side effect. A privileged PostgreSQL user can call functions that end sessions or read server files. The documentation will recommend a database user with read access only.

## `get_config`

`ConfigService` values exist only in a started app, and starting it is what safe mode avoids. Instead, the tool reads the `.env` files.

- **By default: names only**, with whether each is set. This answers the common question, "which variable is missing", and exposes nothing.
- **With `"configValues": true`:** values too, with secret-looking names and URL passwords redacted. Redaction by name misses secrets with unusual names, so it is opt-in.

It also compares with files such as `.env.example`, and lists what is named there but not set.

## Known limits

- A port on this computer can be a tunnel to a remote database. It counts as local.
- Projects that only have `DB_HOST` and similar variables need to add a URL variable.
- The project must have the driver installed: `pg`, `mysql2`, `better-sqlite3` or `sqlite3`, `mongodb` or `mongoose`.
- Turning the tool on takes effect when the agent restarts the MCP server. Turning it off works at once.
