import { type NestModule, ownProviders, readable, type Token, tokenName } from './nest.js';
import type { SchemaInfo } from './snapshot.js';

// The parts of TypeORM 0.3/1 and Mongoose 8/9 used here. The fixtures verify them.
interface Column {
  databaseName: string;
  propertyPath: string;
  isPrimary: boolean;
  isNullable: boolean;
  isGenerated: boolean;
  isArray: boolean;
  isSelect: boolean;
  generationStrategy?: string;
  length: string;
  enum?: unknown[];
  default?: unknown;
}
interface EntityMetadata {
  name: string;
  tablePath: string;
  tableType: string;
  columns: Column[];
  relations: {
    propertyPath: string;
    relationType: string;
    inverseEntityMetadata: EntityMetadata;
    joinColumns: Column[];
    onDelete?: string;
  }[];
  indices: { columns: Column[]; isUnique: boolean }[];
  uniques: { columns: Column[] }[];
}
interface SchemaType {
  instance: string;
  options: Record<string, unknown>;
  schema?: MongooseSchema;
  embeddedSchemaType?: SchemaType;
  $embeddedSchemaType?: SchemaType;
}
interface MongooseSchema {
  paths: Record<string, SchemaType>;
  indexes(): [Record<string, unknown>, Record<string, unknown>][];
}
interface Model {
  modelName: string;
  collection: { name: string };
  schema: MongooseSchema;
  baseModelName?: string;
}

const DRIVERS: [string, string][] = [
  ['pg', 'postgres'],
  ['mysql2', 'mysql'],
  ['mysql', 'mysql'],
  ['mssql', 'mssql'],
  ['oracledb', 'oracle'],
  ['better-sqlite3', 'better-sqlite3'],
  ['sqlite3', 'sqlite'],
  ['sql.js', 'sqljs'],
  ['mongodb', 'mongodb'],
];

function canResolve(require: NodeJS.Require, name: string): boolean {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}

/** An ORM the app uses is loaded by now. Loading an unused one would only cost time. */
const isLoaded = (require: NodeJS.Require, name: string): boolean =>
  canResolve(require, name) && require.resolve(name) in require.cache;

const plainDefault = (value: unknown): unknown =>
  typeof value === 'function' ? String((value as () => unknown)()) : value;

/** Builds TypeORM's own metadata from the entity classes. Nothing connects. */
async function describeTypeOrm(
  modules: NestModule[],
  require: NodeJS.Require,
): Promise<SchemaInfo | undefined> {
  // ponytail: with several data sources, the first one's options are used for all entities.
  const options = modules
    .filter((m) => m.metatype.name === 'TypeOrmCoreModule')
    .flatMap((m) => [...m.providers])
    .filter(([token]) => tokenName(token) === 'TypeOrmModuleOptions')
    .map(([, { inject, instance }]) => (inject ? undefined : instance))
    .find(Boolean) as Record<string, unknown> | undefined;
  if (!isLoaded(require, 'typeorm')) return undefined;

  const typeorm = require('typeorm');
  const declared = (typeorm.getMetadataArgsStorage().tables as { target: unknown }[]).map(
    (table) => table.target,
  );
  if (!options && declared.length === 0) return undefined;

  const type = options?.type ?? DRIVERS.find(([name]) => canResolve(require, name))?.[1];
  const notes = options
    ? []
    : [
        `The connection options are created at runtime, so they could not be read. Assumed type "${String(type)}" ` +
          'and default naming: a custom namingStrategy would change the table and column names.',
      ];
  const own = options?.entities;
  const entities = [
    ...declared,
    ...(Array.isArray(own) ? own : Object.values((own as object | undefined) ?? {})),
  ];
  const source = new typeorm.DataSource({
    ...options,
    type,
    entities: [...new Set(entities)],
    subscribers: [],
    migrations: [],
    cache: false,
    logging: false,
  });
  await source.buildMetadatas();

  const names = (columns: Column[]) => columns.map((column) => column.databaseName);
  return {
    orm: 'typeorm',
    ...(notes.length > 0 && { notes }),
    tables: (source.entityMetadatas as EntityMetadata[]).map((entity) => ({
      name: entity.tablePath,
      entity: entity.name,
      ...(entity.tableType !== 'regular' && { type: entity.tableType }),
      columns: entity.columns.map((column) => ({
        name: column.databaseName,
        ...(column.propertyPath !== column.databaseName && { property: column.propertyPath }),
        type: `${source.driver.normalizeType(column)}${column.length ? `(${column.length})` : ''}${column.isArray ? '[]' : ''}`,
        ...(column.isPrimary && { primary: true }),
        ...(column.isGenerated && { generated: column.generationStrategy ?? true }),
        ...(column.isNullable && { nullable: true }),
        ...(!column.isSelect && { select: false }),
        ...(column.enum && { enum: column.enum }),
        ...(column.default !== undefined && { default: plainDefault(column.default) }),
      })),
      relations: entity.relations.map((relation) => ({
        property: relation.propertyPath,
        type: relation.relationType,
        target: relation.inverseEntityMetadata.tablePath,
        ...(relation.joinColumns.length > 0 && { columns: names(relation.joinColumns) }),
        ...(relation.onDelete && { onDelete: relation.onDelete }),
      })),
      indexes: [
        ...entity.indices.map((i) => ({ columns: names(i.columns), unique: i.isUnique })),
        ...entity.uniques.map((u) => ({ columns: names(u.columns), unique: true })),
      ],
    })),
  };
}

function describeField(type: SchemaType): Record<string, unknown> {
  const { ref, required, enum: values, default: fallback, select } = type.options;
  const item = type.embeddedSchemaType ?? type.$embeddedSchemaType;
  const nested = type.schema ?? item?.schema;
  const target = ref ?? item?.options?.ref;
  return {
    type: item ? `${item.instance ?? 'Mixed'}[]` : type.instance,
    ...(target ? { ref: typeof target === 'string' ? target : tokenName(target as Token) } : {}),
    ...(required ? { required: true } : {}),
    ...(values ? { enum: Array.isArray(values) ? values : Object.values(values) } : {}),
    // Default functions are not run: unlike TypeORM's, they produce values for new documents.
    ...(fallback !== undefined && {
      default: typeof fallback === 'function' ? 'set by a function' : fallback,
    }),
    ...(select === false && { select: false }),
    ...(nested && { fields: describeFields(nested) }),
  };
}

const describeFields = (schema: MongooseSchema): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(schema.paths)
      .filter(([path]) => path !== '__v')
      .map(([path, type]) => [path, describeField(type)]),
  );

/**
 * Runs only the factories @nestjs/mongoose creates for forFeature(), with a connection that is
 * never opened. forFeatureAsync() would run the user's own code, so those are reported instead.
 */
function describeMongoose(modules: NestModule[], require: NodeJS.Require): SchemaInfo | undefined {
  const providers = modules
    .filter((m) => m.metatype.name === 'MongooseModule')
    .flatMap(ownProviders)
    .filter(([, { inject }]) => inject);
  if (!isLoaded(require, 'mongoose')) return undefined;
  const mongoose = require('mongoose');
  if (providers.length === 0 && Object.keys(mongoose.models).length === 0) return undefined;

  mongoose.set({ autoIndex: false, autoCreate: false });
  const factories = new Map(providers);
  const connections = new Map<Token, unknown>();
  const models = new Map<Token, Model | undefined>();

  const build = (token: Token): Model | undefined => {
    if (models.has(token)) return models.get(token);
    const { metatype, inject } = factories.get(token)!;
    const [source] = inject as Token[];
    let model: Model | undefined;
    if ((metatype as object).constructor.name !== 'AsyncFunction' && source) {
      // Discriminators receive their base model, everything else a connection.
      if (!factories.has(source) && !connections.has(source)) {
        connections.set(source, mongoose.createConnection());
      }
      const argument = factories.has(source) ? build(source) : connections.get(source);
      if (argument) model = (metatype as (value: unknown) => Model)(argument);
    }
    models.set(token, model);
    return model;
  };
  for (const token of factories.keys()) build(token);

  const found = [...models.values(), ...(Object.values(mongoose.models) as Model[])];
  const unread = [...models].filter(([, model]) => !model).map(([token]) => tokenName(token));
  return {
    orm: 'mongoose',
    ...(unread.length > 0 && {
      notes: [`Not read, because their schemas are created at runtime: ${unread.join(', ')}`],
    }),
    tables: found.flatMap((model) =>
      model
        ? [
            {
              name: model.collection.name,
              entity: model.modelName,
              ...(model.baseModelName && { discriminatorOf: model.baseModelName }),
              fields: describeFields(model.schema),
              indexes: model.schema.indexes().map(([fields, options]) => ({
                fields,
                ...(options.unique ? { unique: true } : {}),
              })),
            },
          ]
        : [],
    ),
  };
}

/** A failing ORM must not hide the rest of the app, so errors become part of the result. */
export async function describeSchemas(
  modules: NestModule[],
  require: NodeJS.Require,
  describeDrizzle: () => SchemaInfo | undefined,
): Promise<SchemaInfo[]> {
  const result: SchemaInfo[] = [];
  for (const [orm, describe] of [
    ['typeorm', describeTypeOrm],
    ['mongoose', describeMongoose],
    ['drizzle', describeDrizzle],
  ] as const) {
    try {
      const schema = await describe(modules, require);
      if (schema) result.push(readable(schema));
    } catch (error) {
      result.push({ orm, error: (error as Error).message, tables: [] });
    }
  }
  return result;
}
