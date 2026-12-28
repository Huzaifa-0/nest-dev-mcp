---
package: '@nestjs/mongoose'
versionRange: '>=10.0.0 <13.0.0'
order: 24
---

## Mongoose

- Register models with `MongooseModule.forFeature([{ name: Cat.name, schema: CatSchema }])` and inject with `@InjectModel(Cat.name)`.
- Type documents as `HydratedDocument<Cat>`. Do not extend `Document`.
- Give `@Prop()` an explicit type for arrays, references and nested objects. It cannot be inferred: `@Prop([String])`, `@Prop({ type: Types.ObjectId, ref: 'Owner' })`.
- Register schema hooks in `forFeatureAsync()`. A hook added after the model is compiled never runs.
- Start sessions from the injected connection (`@InjectConnection()`), and pass `{ session }` to every operation in the transaction.
- Use `.lean()` for reads that do not need document methods.
