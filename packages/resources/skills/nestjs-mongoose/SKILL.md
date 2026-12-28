---
name: nestjs-mongoose
description: Work with Mongoose in NestJS. Use when adding schemas, references, subdocuments, hooks, indexes or transactions, or mocking models in tests.
metadata:
  package: '@nestjs/mongoose'
  versionRange: '>=10.0.0 <13.0.0'
---

# Mongoose in NestJS

## Schema and service

```ts
// src/cats/cat.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Cat {
  @Prop({ required: true, unique: true })
  name!: string;

  @Prop([String])
  tags!: string[];

  // An id until it is populated.
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Owner', index: true })
  owner!: Types.ObjectId;
}

export type CatDocument = HydratedDocument<Cat>;
export const CatSchema = SchemaFactory.createForClass(Cat);
```

```ts
// src/cats/cats.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { Cat, CatDocument } from './cat.schema';

@Injectable()
export class CatsService {
  constructor(
    @InjectModel(Cat.name) private readonly cats: Model<Cat>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async rename(id: string, name: string): Promise<CatDocument> {
    const cat = await this.cats
      .findByIdAndUpdate(id, { $set: { name } }, { returnDocument: 'after', runValidators: true })
      .exec();
    if (!cat) throw new NotFoundException(`Cat ${id} not found`);
    return cat;
  }

  // Transactions need a replica set.
  async replaceAll(cats: Cat[]): Promise<void> {
    await this.connection.transaction(async (session) => {
      await this.cats.deleteMany({}, { session });
      await this.cats.insertMany(cats, { session });
    });
  }
}
```

## Hooks

Register them before the model is compiled, in the feature module:

```ts
// src/cats/cats.module.ts
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cat, CatSchema } from './cat.schema';
import { CatsService } from './cats.service';

@Module({
  imports: [
    MongooseModule.forFeatureAsync([
      {
        name: Cat.name,
        useFactory: () => {
          CatSchema.pre('save', async function () {
            this.name = this.name.trim();
          });
          return CatSchema;
        },
      },
    ]),
  ],
  providers: [CatsService],
})
export class CatsModule {}
```

- Use `function`, not an arrow function, so `this` is the document.
- Without hooks, `forFeature([{ name: Cat.name, schema: CatSchema }])` is enough.
- `save` hooks do not run for `updateOne()` or `findByIdAndUpdate()`.

## Notes

- `unique: true` creates an index; it is not a validator. Handle the duplicate key error (`code === 11000`).
- Validate ids from requests before querying. An invalid one throws `CastError`, which becomes a 500.
- Never pass a request body or query straight in as a filter. A value such as `{ "$ne": null }` changes the query.
- Mock a model with `{ provide: getModelToken(Cat.name), useValue: { findById: jest.fn() } }`. Queries are chained, so the mock must return an object with `exec()`.
