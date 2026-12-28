---
package: '@prisma/client'
versionRange: '>=5.0.0 <8.0.0'
order: 22
---

## Prisma

- Inject the project's `PrismaService`. Do not create a `PrismaClient` elsewhere; each one opens its own connection pool.
- After editing the schema, run `npx prisma migrate dev --name <change>`, then `npx prisma generate`. Never edit a migration that has been applied.
- In an interactive transaction, send every query through `tx`. Queries through `this.prisma` run outside it.
- Do not return whole records that contain secrets. Use `select` or `omit`.
