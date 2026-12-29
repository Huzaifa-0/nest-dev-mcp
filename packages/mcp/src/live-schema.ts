import { type Connection, runQuery } from './query.js';
import { redact } from './redact.js';

// Fixed queries on the system catalogs. Both list one row per column and per constraint.
const COLUMNS = {
  postgres: `
    SELECT CASE n.nspname WHEN 'public' THEN '' ELSE n.nspname || '.' END || c.relname AS "table",
      c.relkind IN ('v', 'm') AS "view", a.attname AS "name",
      format_type(a.atttypid, a.atttypmod) AS "type", NOT a.attnotnull AS "nullable",
      CASE WHEN a.attidentity <> '' THEN 'identity' ELSE pg_get_expr(d.adbin, d.adrelid) END AS "default",
      (SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = a.atttypid) AS "enum"
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition AND a.attnum > 0
      AND NOT a.attisdropped AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
    ORDER BY 1, a.attnum`,
  mysql: `
    SELECT c.TABLE_NAME AS \`table\`, t.TABLE_TYPE = 'VIEW' AS \`view\`, c.COLUMN_NAME AS \`name\`,
      c.COLUMN_TYPE AS \`type\`, c.IS_NULLABLE = 'YES' AS \`nullable\`,
      IF(c.EXTRA LIKE '%auto_increment%', 'auto_increment', c.COLUMN_DEFAULT) AS \`default\`
    FROM information_schema.COLUMNS c
    JOIN information_schema.TABLES t USING (TABLE_SCHEMA, TABLE_NAME)
    WHERE c.TABLE_SCHEMA = DATABASE()
    ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`,
  sqlite: `
    SELECT m.name AS "table", m.type = 'view' AS "view", p.name AS "name", p.type AS "type",
      p."notnull" = 0 AND p.pk = 0 AS "nullable", p.dflt_value AS "default"
    FROM sqlite_master m JOIN pragma_table_info(m.name) p
    WHERE m.type IN ('table', 'view') AND m.name NOT LIKE 'sqlite_%'
    ORDER BY m.name, p.cid`,
};
const CONSTRAINTS = {
  postgres: `
    SELECT CASE n.nspname WHEN 'public' THEN '' ELSE n.nspname || '.' END || c.relname AS "table", x.text
    FROM (
      SELECT conrelid AS id, pg_get_constraintdef(oid) AS text FROM pg_constraint WHERE contype IN ('p', 'u', 'f', 'c', 'x')
      UNION ALL
      SELECT indrelid, pg_get_indexdef(indexrelid) FROM pg_index
      WHERE NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conindid = indexrelid AND contype IN ('p', 'u', 'x'))
    ) x
    JOIN pg_class c ON c.oid = x.id
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_' AND NOT c.relispartition
    ORDER BY 1, 2`,
  mysql: `
    SELECT TABLE_NAME AS \`table\`, CONCAT(
      CASE WHEN INDEX_NAME = 'PRIMARY' THEN 'PRIMARY KEY' WHEN MAX(NON_UNIQUE) = 0 THEN 'UNIQUE' ELSE 'INDEX' END,
      ' (', GROUP_CONCAT(COALESCE(COLUMN_NAME, 'expression') ORDER BY SEQ_IN_INDEX SEPARATOR ', '), ')') AS text
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() GROUP BY TABLE_NAME, INDEX_NAME
    UNION ALL
    SELECT TABLE_NAME, CONCAT('FOREIGN KEY (', GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION SEPARATOR ', '),
      ') REFERENCES ', MAX(REFERENCED_TABLE_NAME), '(',
      GROUP_CONCAT(REFERENCED_COLUMN_NAME ORDER BY ORDINAL_POSITION SEPARATOR ', '), ')')
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL GROUP BY TABLE_NAME, CONSTRAINT_NAME`,
  sqlite: `
    SELECT "table", 'PRIMARY KEY (' || group_concat(name, ', ') || ')' AS text FROM (
      SELECT m.name AS "table", p.name AS name FROM sqlite_master m JOIN pragma_table_info(m.name) p
      WHERE m.type = 'table' AND p.pk > 0 ORDER BY m.name, p.pk) GROUP BY "table"
    UNION ALL
    SELECT "table", 'UNIQUE (' || group_concat(name, ', ') || ')' FROM (
      SELECT m.name AS "table", l.name AS "index", i.name AS name
      FROM sqlite_master m JOIN pragma_index_list(m.name) l JOIN pragma_index_info(l.name) i
      WHERE m.type = 'table' AND l.origin = 'u' ORDER BY l.name, i.seqno) GROUP BY "table", "index"
    UNION ALL
    SELECT m.name, 'FOREIGN KEY (' || group_concat(f."from", ', ') || ') REFERENCES ' || f."table" ||
      coalesce('(' || group_concat(f."to", ', ') || ')', '')
    FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f WHERE m.type = 'table' GROUP BY m.name, f.id
    UNION ALL
    SELECT tbl_name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL`,
};

const MAX_ROWS = 20_000;

interface ColumnRow {
  table: string;
  view: unknown;
  name: string;
  type: string;
  nullable: unknown;
  default: string | null;
  enum?: string[] | null;
}

/** The tables or collections that exist in the database right now. */
export async function readLiveSchema(root: string, connection: Connection) {
  const { kind } = connection;
  const run = (query: object) => runQuery(root, connection, query, MAX_ROWS);
  if (kind === 'mongodb') {
    const tables = (await run({ describe: true })) as { name: string }[];
    return {
      database: kind,
      notes: ['Fields are taken from 20 documents per collection, so rare ones can be missing.'],
      tables,
    };
  }

  const [columns, constraints] = (await Promise.all([
    run({ sql: COLUMNS[kind] }),
    run({ sql: CONSTRAINTS[kind] }),
  ])) as [ColumnRow[], { table: string; text: string }[]];
  const tables = new Map<string, { name: string; columns: unknown[]; constraints: string[] }>();
  for (const { table, view, name, type, nullable, default: value, enum: values } of columns) {
    if (!tables.has(table)) {
      tables.set(table, {
        name: table,
        ...(Boolean(view) && { type: 'view' }),
        columns: [],
        constraints: constraints.filter((c) => c.table === table).map((c) => c.text),
      });
    }
    tables.get(table)!.columns.push({
      name,
      type,
      ...(Boolean(nullable) && { nullable: true }),
      ...(value !== null && { default: redact(value) }),
      ...(values && { enum: values }),
    });
  }
  return { database: kind, tables: [...tables.values()] };
}
