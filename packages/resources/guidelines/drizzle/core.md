---
package: 'drizzle-orm'
versionRange: '>=0.35.0 <2.0.0'
order: 45
---

## Drizzle

- Inside `db.transaction()`, run every query on `tx`. The injected database uses another connection.
- `update()` and `delete()` change every row unless `where()` is called.
- Change tables in the schema file, then create a migration with `drizzle-kit generate`. Do not edit applied migrations.
- The relations API differs between 0.x and 1.x. Check the installed version before writing `db.query` code.
