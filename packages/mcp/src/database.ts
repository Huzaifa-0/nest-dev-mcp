import { projectDependencies } from '@nest-dev-mcp/core';
import type { InspectResult } from './app.js';
import { readLiveSchema } from './live-schema.js';
import { type PrismaSchema, readPrismaSchema } from './prisma.js';
import { findConnection } from './query.js';
import { redact } from './redact.js';

// Above this, a call without a filter lists names only, to keep the answer small.
const MAX_FULL = 20;
const HINT = 'Only names are listed. Pass "table" for columns, relations and indexes.';

const includes = (text: string, part: string) => text.toLowerCase().includes(part.toLowerCase());

function describePrisma({ files, provider, blocks }: PrismaSchema, table?: string) {
  const base = { orm: 'prisma', files, provider };
  const models = blocks.filter((b) => b.kind !== 'enum');
  const matching = models.filter(
    (b) =>
      !table ||
      includes(b.name, table) ||
      includes(/@@map\([^)]*\)/.exec(b.text)?.[0] ?? '', table),
  );
  if (!table && models.length > MAX_FULL) {
    return { ...base, hint: HINT, tables: models.map((b) => b.name) };
  }
  const text = matching.map((b) => b.text).join('\n\n');
  const enums = blocks.filter((b) => b.kind === 'enum' && new RegExp(`\\b${b.name}\\b`).test(text));
  return { ...base, schema: [text, ...enums.map((b) => b.text)].filter(Boolean).join('\n\n') };
}

function pickTables<T extends { tables: { name: string; entity?: string }[] }>(
  { tables, ...rest }: T,
  table?: string,
) {
  const matching = tables.filter(
    (t) => !table || includes(t.name, table) || includes(t.entity ?? '', table),
  );
  if (table || tables.length <= MAX_FULL) return { ...rest, tables: matching };
  return { ...rest, hint: HINT, tables: tables.map((t) => t.name) };
}

/** The schema the database really has. */
export async function liveSchema(root: string, table?: string) {
  return pickTables(await readLiveSchema(root, findConnection(root)), table);
}

/** The schema as the code defines it. Nothing connects to the database. */
export async function databaseSchema(
  root: string,
  inspect: () => Promise<InspectResult>,
  table?: string,
) {
  const prisma = readPrismaSchema(root);
  const databases: unknown[] = prisma ? [describePrisma(prisma, table)] : [];
  // A Prisma project without another ORM does not need its app loaded.
  const dependencies = projectDependencies(root);
  if (prisma && !['typeorm', 'mongoose', 'drizzle-orm'].some((orm) => dependencies[orm]))
    return { databases };

  let app: InspectResult;
  try {
    app = await inspect();
  } catch (error) {
    if (!prisma) throw error;
    const warning = `Only Prisma is shown. ${redact((error as Error).message)}`;
    return { warning, databases };
  }
  const { snapshot, ...info } = app;
  for (const { error, ...schema } of snapshot.schemas) {
    databases.push({ ...pickTables(schema, table), ...(error && { error: redact(error) }) });
  }
  if (databases.length === 0) return 'No TypeORM, Mongoose, Prisma or Drizzle schema was found.';
  return { ...info, databases };
}
