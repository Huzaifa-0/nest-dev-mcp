// The same small schema in TypeORM and Mongoose. `async: true` hides the options in factories.
const { decorate, property } = require('./decorate.cjs');

module.exports = (load, { async = false, fail = false } = {}) => {
  const { Module } = load('@nestjs/common');
  const orm = load('typeorm');
  const { TypeOrmModule } = load('@nestjs/typeorm');
  const { MongooseModule, Prop, Schema, SchemaFactory } = load('@nestjs/mongoose');
  const mongoose = load('mongoose');

  const mustNotRun = () => {
    throw new Error('factories must not run');
  };

  class Author {}
  class Book {}
  property(Author, 'id', Number, orm.PrimaryGeneratedColumn());
  property(Author, 'fullName', String, orm.Column({ length: 80, unique: true }));
  property(Author, 'secret', String, orm.Column({ nullable: true, select: false }));
  property(
    Author,
    'books',
    Array,
    orm.OneToMany(
      () => Book,
      (book) => book.author,
    ),
  );
  decorate(Author, orm.Entity('authors'));
  property(Book, 'id', String, orm.PrimaryGeneratedColumn('uuid'));
  property(
    Book,
    'status',
    String,
    orm.Column({ type: 'simple-enum', enum: ['draft', 'out'], default: 'draft' }),
  );
  property(Book, 'createdAt', Date, orm.CreateDateColumn());
  property(
    Book,
    'author',
    Author,
    orm.ManyToOne(
      () => Author,
      (a) => a.books,
      { onDelete: 'CASCADE' },
    ),
  );
  decorate(Book, orm.Entity(), orm.Index(['status', 'createdAt']));

  class Address {}
  property(Address, 'city', String, Prop({ required: true }));
  decorate(Address, Schema({ _id: false }));
  class Cat {}
  property(Cat, 'name', String, Prop({ required: true, unique: true }));
  property(Cat, 'mood', String, Prop({ enum: ['happy', 'cross'], default: 'happy' }));
  property(Cat, 'born', Date, Prop({ default: Date.now }));
  property(Cat, 'tags', Array, Prop([String]));
  property(Cat, 'address', Address, Prop({ type: SchemaFactory.createForClass(Address) }));
  property(Cat, 'owner', Object, Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Owner' }));
  property(Cat, 'friends', Array, Prop([{ type: mongoose.Schema.Types.ObjectId, ref: 'Cat' }]));
  decorate(Cat, Schema());
  class Lion {}
  property(Lion, 'mane', Boolean, Prop());
  decorate(Lion, Schema());
  const schema = (cls) => SchemaFactory.createForClass(cls);

  class SnakeNaming extends orm.DefaultNamingStrategy {
    columnName(name, custom) {
      return custom ?? name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    }
  }
  const options = {
    type: fail ? 'nonsense' : 'sqljs',
    entities: [],
    autoLoadEntities: true,
    namingStrategy: new SnakeNaming(),
  };

  class AppModule {}
  decorate(
    AppModule,
    Module({
      imports: [
        async
          ? TypeOrmModule.forRootAsync({ useFactory: mustNotRun })
          : TypeOrmModule.forRoot(options),
        TypeOrmModule.forFeature([Author, Book]),
        // Nothing listens here: a connection attempt would fail the test.
        MongooseModule.forRoot('mongodb://user:hunter2@127.0.0.1:1/none'),
        async
          ? MongooseModule.forFeatureAsync([{ name: 'Cat', useFactory: mustNotRun }])
          : MongooseModule.forFeature([
              {
                name: 'Cat',
                schema: schema(Cat),
                discriminators: [{ name: 'Lion', schema: schema(Lion) }],
              },
            ]),
      ],
    }),
  );
  return AppModule;
};
