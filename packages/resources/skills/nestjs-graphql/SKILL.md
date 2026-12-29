---
name: nestjs-graphql
description: Build a code-first GraphQL API with @nestjs/graphql and Apollo. Use when adding types, resolvers, mutations or subscriptions, protecting resolvers with guards, fixing slow nested fields (N+1), or upgrading the GraphQL packages.
metadata:
  package: '@nestjs/graphql'
  versionRange: '^12.0.0 || ^13.0.0 || ^14.0.0'
---

# GraphQL

If the project has `typePaths` in `GraphQLModule`, it is schema first: edit the `.graphql` files instead, and keep that style.

| NestJS | `@nestjs/graphql`, `@nestjs/apollo` | `@apollo/server`                         |
| ------ | ----------------------------------- | ---------------------------------------- |
| 10     | 12                                  | 4                                        |
| 11     | 13                                  | 4, or 5 with `@as-integrations/express5` |
| 12     | 14                                  | 5 with `@as-integrations/express5`       |

## Setup

```ts
// src/graphql.module.ts
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      subscriptions: { 'graphql-ws': true },
    }),
  ],
})
export class GraphqlModule {}
```

## Types

```ts
// src/posts/post.model.ts
import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class Author {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;
}

@ObjectType()
export class Post {
  @Field(() => Int)
  id!: number;

  @Field()
  title!: string;

  @Field(() => String, { nullable: true })
  summary!: string | null;

  authorId!: number;
}
```

- `number` becomes `Float` unless you write `() => Int`. Arrays, enums and unions like `string | null` need the type function. Call `registerEnumType()` for each enum.
- Fields are required in the schema unless `nullable: true`. A `null` in a required field removes the whole parent object from the answer.
- A property without `@Field()`, such as `authorId`, stays private. If `nest-cli.json` lists the `@nestjs/graphql` plugin, every property becomes a field, so mark private ones with `@HideField()`.
- Arguments use a separate `@InputType()` class. Validate it with class-validator, as for REST.

## Resolver with nested fields

`@ResolveField()` runs once for each parent, so loading there causes one query per row. A loader collects the ids and asks once:

```ts
// src/posts/authors.loader.ts
import { Injectable, Scope } from '@nestjs/common';
import DataLoader from 'dataloader';
import { AuthorsService } from './authors.service';
import { Author } from './post.model';

@Injectable({ scope: Scope.REQUEST })
export class AuthorsLoader extends DataLoader<number, Author | null> {
  constructor(authors: AuthorsService) {
    super(async (ids) => {
      const byId = new Map(
        (await authors.findByIds([...ids])).map((author) => [author.id, author]),
      );
      return ids.map((id) => byId.get(id) ?? null);
    });
  }
}
```

```ts
// src/posts/posts.resolver.ts
import { Args, Int, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { AuthorsLoader } from './authors.loader';
import { Author, Post } from './post.model';
import { PostsService } from './posts.service';

@Resolver(() => Post)
export class PostsResolver {
  constructor(
    private readonly posts: PostsService,
    private readonly authors: AuthorsLoader,
  ) {}

  @Query(() => [Post])
  latestPosts(
    @Args('limit', { type: () => Int, defaultValue: 20 }) limit: number,
  ): Promise<Post[]> {
    return this.posts.findLatest(limit);
  }

  @ResolveField(() => Author, { nullable: true })
  author(@Parent() post: Post): Promise<Author | null> {
    return this.authors.load(post.authorId);
  }
}
```

- The loader must be request scoped. A singleton keeps results forever and shares them between users.
- Return one result per id, in the same order. SQL `IN` does neither.
- List resolvers and loaders in `providers`, not `controllers`. `import DataLoader from 'dataloader'` needs `esModuleInterop`.

## Guards

```ts
// src/auth/gql-auth.guard.ts
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

@Injectable()
export class GqlAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { req } = GqlExecutionContext.create(context).getContext<{ req: { user?: unknown } }>();
    if (!req.user) throw new UnauthorizedException();
    return true;
  }
}
```

- `switchToHttp().getRequest()` is `undefined` in a resolver. With `@nestjs/passport`, override `getRequest()` to return `getContext().req`.
- Guards, interceptors and filters run for queries and mutations, not for `@ResolveField()`. Check access to a nested field in its service, or turn it on with `fieldResolverEnhancers: ['guards']`.
- Errors come back in `errors` with HTTP 200, so test `body.errors` and not only the status.

## Subscriptions

- Return `pubSub.asyncIterableIterator('postAdded')` (`asyncIterator` before `graphql-subscriptions` 3) and publish `{ postAdded: post }`, keyed by the name of the subscription.
- `PubSub` lives in one process. With several instances, use one backed by Redis.
- There are no HTTP headers per message. Authenticate in `onConnect` of `graphql-ws`, from `connectionParams`.

## Upgrading to version 14

- `subscriptions-transport-ws` is gone. Use `graphql-ws` on the server and in the clients, which cannot talk to each other otherwise.
- `playground` now only switches GraphiQL on or off. Use `graphiql`.

## In production

Limit query depth or complexity, since one small query can ask for a huge result. Search the docs for `complexity`.
