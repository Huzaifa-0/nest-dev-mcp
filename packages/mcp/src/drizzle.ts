import { existsSync } from 'node:fs';
import type { SchemaInfo } from './snapshot.js';

// The parts of Drizzle 0.3x to 1 used here. The fixtures verify them.
interface Column {
  name: string;
  keyAsName?: boolean;
  table: object;
  primary: boolean;
  notNull: boolean;
  isUnique: boolean;
  default?: unknown;
  defaultFn?: unknown;
  generated?: unknown;
  generatedIdentity?: unknown;
  autoIncrement?: boolean;
  enumValues?: string[];
  getSQLType(): string;
}
interface TableConfig {
  name: string;
  schema?: string;
  columns: Column[];
  foreignKeys: {
    reference(): { columns: Column[]; foreignColumns: Column[] };
    onDelete?: string;
  }[];
  indexes: { config: { columns: { name?: string }[]; unique?: boolean } }[];
  primaryKeys: { columns: Column[] }[];
  uniqueConstraints: { columns: Column[] }[];
}
type DrizzleModule = Record<string, unknown> & { getTableConfig(table: object): TableConfig };
type Constructor = new (...args: unknown[]) => object;

const DIALECTS = {
  'pg-core': 'PgTable',
  'mysql-core': 'MySqlTable',
  'sqlite-core': 'SQLiteTable',
};

const NAME = Symbol.for('drizzle:Name');
const SCHEMA = Symbol.for('drizzle:Schema');
const tableName = (table: object): string => {
  const { [NAME]: name, [SCHEMA]: schema } = table as Record<symbol, string | undefined>;
  return schema ? `${schema}.${name}` : String(name);
};

/** Drizzle's sql`...` values keep their text in chunks. */
function defaultValue({ default: value, defaultFn }: Column): unknown {
  if (value === undefined) return defaultFn ? 'set by a function' : undefined;
  const chunks = (value as { queryChunks?: { value?: unknown }[] } | null)?.queryChunks;
  return chunks ? chunks.map((chunk) => String(chunk?.value ?? '?')).join('') : value;
}

function describeTable({ getTableConfig }: DrizzleModule, table: object) {
  const config = getTableConfig(table);
  const names = (columns: { name?: string }[]) => columns.map(({ name }) => name ?? 'expression');
  const primary = new Set(names(config.primaryKeys.flatMap(({ columns }) => columns)));
  const properties = new Map(
    Object.entries(table).map(([property, column]) => [column as unknown, property]),
  );
  return {
    name: tableName(table),
    columns: config.columns.map((column) => {
      const property = properties.get(column);
      const value = defaultValue(column);
      const isPrimary = column.primary || primary.has(column.name);
      return {
        name: column.name,
        ...(property && property !== column.name && { property }),
        type: column.getSQLType(),
        ...(isPrimary && { primary: true }),
        ...((column.generatedIdentity || column.generated || column.autoIncrement) && {
          generated: true,
        }),
        ...(!column.notNull && !isPrimary && { nullable: true }),
        ...(column.enumValues?.length && { enum: column.enumValues }),
        ...(value !== undefined && { default: value }),
      };
    }),
    relations: config.foreignKeys.map((key) => {
      const { columns, foreignColumns } = key.reference();
      return {
        columns: names(columns),
        target: foreignColumns[0] && tableName(foreignColumns[0].table),
        targetColumns: names(foreignColumns),
        ...(key.onDelete && { onDelete: key.onDelete }),
      };
    }),
    indexes: [
      ...config.columns
        .filter((column) => column.isUnique)
        .map(({ name }) => ({ columns: [name], unique: true })),
      ...config.uniqueConstraints.map(({ columns }) => ({ columns: names(columns), unique: true })),
      ...config.indexes.map(({ config: { columns, unique } }) => ({
        columns: names(columns),
        unique: Boolean(unique),
      })),
    ],
  };
}

/**
 * Drizzle tables are plain exports that Nest never sees, and bundling hides their files. So this
 * records each table as it is created: `super()` looks up the parent class at call time, which
 * allows inserting a class between Drizzle's table classes and their parent. Call it before the
 * app loads.
 */
export async function recordDrizzle(
  require: NodeJS.Require,
  load: (file: string) => Promise<Record<string, unknown>>,
): Promise<() => SchemaInfo | undefined> {
  const found: { source: DrizzleModule; table: object }[] = [];
  for (const [path, className] of Object.entries(DIALECTS)) {
    let file: string;
    try {
      file = require.resolve(`drizzle-orm/${path}`);
    } catch {
      continue;
    }
    // Drizzle 0.x has separate CommonJS and ESM copies. The app may use either.
    const files = [file, file.replace(/\.cjs$/, '.js')].filter(existsSync);
    for (const copy of new Set(files)) {
      const source = (await load(copy)) as DrizzleModule;
      const table = source[className] as Constructor | undefined;
      if (!table) continue;
      const parent = Object.getPrototypeOf(table) as Constructor;
      Object.setPrototypeOf(
        table,
        class extends parent {
          constructor(...args: unknown[]) {
            super(...args);
            found.push({ source, table: this });
          }
        },
      );
    }
  }

  return () => {
    if (found.length === 0) return undefined;
    const guessed = found.some(({ table }) =>
      Object.values(table).some(
        (column: Partial<Column> | null) => column?.keyAsName && /[A-Z]/.test(column.name ?? ''),
      ),
    );
    return {
      orm: 'drizzle',
      ...(guessed && {
        notes: [
          'Some columns have no explicit name, so their property name is shown. ' +
            'If drizzle() is given a "casing" option, the names in the database follow it.',
        ],
      }),
      tables: found.map(({ source, table }) => describeTable(source, table)),
    };
  };
}
