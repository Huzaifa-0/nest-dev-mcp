---
name: nestjs-drizzle
description: Work with Drizzle ORM in NestJS. Use when registering the database, changing tables, writing queries, relations or transactions, creating migrations, or mocking the database in tests.
metadata:
  package: 'drizzle-orm'
  versionRange: '>=0.35.0 <2.0.0'
---

# Drizzle in NestJS

`database_schema` lists the tables and columns the app defines. Check it before writing a query.

## Tables

```ts
// src/db/schema.ts
import { index, integer, pgTable, text } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  email: text('email').notNull().unique(),
  credits: integer('credits').notNull().default(0),
});

export const posts = pgTable(
  'posts',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    title: text('title').notNull(),
    authorId: integer('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (table) => [index('posts_author').on(table.authorId)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
```

Columns are nullable unless `.notNull()` is set. PostgreSQL does not index foreign keys by itself.

## Registering the database

On NestJS 11 and 12, `@nestjs/drizzle` provides the database everywhere and closes it on shutdown:

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { UsersService } from './users/users.service';

@Module({
  imports: [
    DrizzleModule.forRootAsync({
      useFactory: () => ({ drizzle, connection: process.env.DATABASE_URL! }),
    }),
  ],
  providers: [UsersService],
})
export class AppModule {}
```

Inject it with `@InjectDrizzle()`. There is no `forFeature()`: import the tables where you need them.

On NestJS 10, or if the project already has its own provider for the database, use that one. Do not add a second.

## Queries and transactions

```ts
// src/users/users.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { users, type NewUser, type User } from '../db/schema';

@Injectable()
export class UsersService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async findOne(id: number): Promise<User> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }

  async create(user: NewUser): Promise<User> {
    const [created] = await this.db.insert(users).values(user).returning();
    return created!;
  }

  // Commits when the callback resolves, rolls back when it throws.
  async transfer(fromId: number, toId: number, amount: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const paid = await tx
        .update(users)
        .set({ credits: sql`${users.credits} - ${amount}` })
        .where(and(eq(users.id, fromId), gte(users.credits, amount)))
        .returning({ id: users.id });
      if (paid.length === 0) throw new Error('Not enough credits');
      await tx
        .update(users)
        .set({ credits: sql`${users.credits} + ${amount}` })
        .where(eq(users.id, toId));
    });
  }
}
```

- Inside a transaction, every query goes through `tx`. `this.db` uses another connection. Pass `tx` to other methods as a parameter.
- `update()` and `delete()` without `where()` change every row.
- Values inside `` sql`...` `` are sent as parameters. `sql.raw()` is not: never give it user input.
- MySQL has no `.returning()`. Use `.$returningId()` after an insert.

## Relations

`db.query` needs relations, and foreign keys do not create them. The API depends on the version of `drizzle-orm`:

- **1.x:** `defineRelations(schema, (r) => ({ ... }))`, passed as `relations`. Filters are objects: `where: { id }`.
- **0.x:** `relations(users, ({ many }) => ({ ... }))` for each table, passed inside `schema`. Filters are expressions: `where: eq(users.id, id)`.

## Migrations

1. Change the tables.
2. Run `npx drizzle-kit generate`. A renamed column asks whether it is new. The wrong answer drops data.
3. Read the generated SQL, then run `npx drizzle-kit migrate`.

`drizzle-kit push` changes the database without a migration file. Keep it for local experiments.

## Unit tests

Mocking the query chain tests little. Put queries in a repository class and mock that, or run them against a real test database. The token for `.overrideProvider()` is `getDrizzleToken()` from `@nestjs/drizzle`.
