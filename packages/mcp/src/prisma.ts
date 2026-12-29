import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseJsonObject, readText } from '@nest-dev-mcp/core';

export interface PrismaBlock {
  kind: string;
  name: string;
  text: string;
}
export interface PrismaSchema {
  files: string[];
  provider?: string;
  blocks: PrismaBlock[];
}

const CONFIG_FILES = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs'].flatMap((ext) => [
  `prisma.config.${ext}`,
  `.config/prisma.${ext}`,
]);

/** The configured location, or Prisma's defaults. */
function schemaPath(root: string): string | undefined {
  const pkg = readText(join(root, 'package.json'));
  const setting = pkg && (parseJsonObject(pkg, 'package.json').prisma as { schema?: unknown });
  // ponytail: finds a literal `schema: '...'` only. Running the config would need a TypeScript loader.
  const configured = CONFIG_FILES.map(
    (file) => /\bschema:\s*(["'`])([^"'`$]+)\1/.exec(readText(join(root, file)) ?? '')?.[2],
  ).find(Boolean);
  const candidates = [
    typeof setting === 'object' && typeof setting.schema === 'string' ? setting.schema : undefined,
    configured,
    'prisma/schema.prisma',
    'schema.prisma',
    'prisma/schema',
  ];
  return candidates.flatMap((path) => (path ? [join(root, path)] : [])).find(existsSync);
}

/** Reads the Prisma schema files. Connection settings are left out. */
export function readPrismaSchema(root: string): PrismaSchema | undefined {
  const path = schemaPath(root);
  if (!path) return undefined;
  const files = statSync(path).isDirectory()
    ? readdirSync(path, { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.prisma'))
        .sort()
        .map((name) => join(path, name))
    : [path];
  const text = files.map((file) => readText(file) ?? '').join('\n');
  const provider = /^datasource\s[^}]*?\bprovider\s*=\s*"(\w+)"/m.exec(text)?.[1];
  return {
    files: files.map((file) => relative(root, file).replaceAll('\\', '/')),
    ...(provider && { provider }),
    blocks: [...text.matchAll(/^(model|view|type|enum)\s+(\w+)\s*\{[^]*?^\}/gm)].map(
      ([block, kind, name]) => ({ kind: kind!, name: name!, text: block.replaceAll('\r\n', '\n') }),
    ),
  };
}
