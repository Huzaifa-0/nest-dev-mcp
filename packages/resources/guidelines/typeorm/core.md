---
package: 'typeorm'
versionRange: '^0.3.0 || ^1.0.0'
order: 20
---

## TypeORM

- Register entities with `TypeOrmModule.forFeature([User])` in the module that owns them, and inject with `@InjectRepository(User)`.
- Never enable `synchronize` in production. Schema changes go through migrations.
- Inside a transaction, use only the manager you were given. Injected repositories run outside it.
- Rethrow after a rollback. A swallowed error looks like success to the caller.
- Pass `relations` and `select` as objects: `relations: { posts: true }`.
