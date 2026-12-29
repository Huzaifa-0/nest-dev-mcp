import { projectDependencies } from '@nest-dev-mcp/core';
import type { InspectResult } from './app.js';
import { type PrismaSchema, readPrismaSchema } from './prisma.js';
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
  if (prisma && !dependencies.typeorm && !dependencies.mongoose) return { databases };

  let app: InspectResult;
  try {
    app = await inspect();
  } catch (error) {
    if (!prisma) throw error;
    const warning = `Only Prisma is shown. ${redact((error as Error).message)}`;
    return { warning, databases };
  }
  const { snapshot, warning } = app;
  for (const { tables, error, ...rest } of snapshot.schemas) {
    const matching = tables.filter(
      (t) => !table || includes(t.name, table) || includes(t.entity, table),
    );
    const brief = !table && tables.length > MAX_FULL;
    databases.push({
      ...rest,
      ...(error && { error: redact(error) }),
      ...(brief && { hint: HINT }),
      tables: brief ? matching.map((t) => t.name) : matching,
    });
  }
  if (databases.length === 0) return 'No TypeORM, Mongoose or Prisma schema was found.';
  return { warning, databases };
}
