---
name: nestjs-typeorm
description: Work with TypeORM in NestJS. Use when adding entities or relations, writing transactions or migrations, mocking repositories, or debugging repository injection errors.
metadata:
  package: 'typeorm'
  versionRange: '^0.3.0 || ^1.0.0'
---

# TypeORM in NestJS

## Entity, module and service

```ts
// src/users/user.entity.ts
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity()
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  email!: string;

  @Column({ default: 0 })
  credits!: number;
}
```

```ts
// src/users/users.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  async findOne(id: number): Promise<User> {
    const user = await this.users.findOneBy({ id });
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }

  // Commits when the callback resolves, rolls back when it throws.
  async transfer(fromId: number, toId: number, amount: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .update(User)
        .set({ credits: () => 'credits - :amount' })
        .where('id = :fromId AND credits >= :amount', { fromId, amount })
        .execute();
      if (!result.affected) throw new Error('Not enough credits');
      await manager.increment(User, { id: toId }, 'credits', amount);
    });
  }
}
```

```ts
// src/users/users.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { UsersService } from './users.service';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
```

Use a `QueryRunner` only when the callback form is not enough. Then roll back in `catch`, rethrow, and call `release()` in `finally`.

## Migrations

1. Change the entity.
2. Generate with the project's script, or `npx typeorm migration:generate <path>/<Name> -d <compiled data source>`.
3. Read the generated SQL. A renamed column often shows up as a drop and an add, which loses data.
4. Run `migration:run`. Migrations have no dependency injection.

The CLI needs a file that exports a `DataSource`. It does not read `TypeOrmModule` options, so keep both on the same settings.

## Unit tests

Provide a mock under the repository token: `{ provide: getRepositoryToken(User), useValue: { findOneBy: jest.fn() } }`. Import `getRepositoryToken` from `@nestjs/typeorm`.

## Common errors

- `Nest can't resolve dependencies of UsersService (?)`: the module that declares the service lacks `TypeOrmModule.forFeature([User])`.
- `No metadata for "User" was found`: the entity is not registered with the data source. With `autoLoadEntities: true`, it must be in some `forFeature()`. An entity reached only through a relation is not loaded.
- To use `UserRepository` in another module, export `TypeOrmModule`, or better, export the service.
