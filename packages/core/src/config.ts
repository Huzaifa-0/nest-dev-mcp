import { join } from 'node:path';
import { z } from 'zod';
import { readText } from './files.js';

export const CONFIG_FILE = 'nest-dev-mcp.json';

// Loose objects: keys we do not know are kept when the file is rewritten.
export const configSchema = z.looseObject({
  agents: z.array(z.string()),
  guidelines: z.boolean().default(true),
  skills: z.boolean().default(true),
  rules: z.boolean().default(true),
  /** Modules that register more agents. Packages, or paths relative to the project. */
  plugins: z.array(z.string()).optional(),
  mcp: z
    .looseObject({
      entry: z.string().min(1).default('src/app.module.ts'),
      exportName: z.string().min(1).default('AppModule'),
      /** Apps of a monorepo that nest-cli.json does not list, by name, with their compiled main file. */
      projects: z.record(z.string().min(1), z.string().min(1)).optional(),
      sideEffects: z.enum(['safe']).default('safe'),
      /** Turns on the database_query tool. */
      database: z
        .looseObject({
          urlEnv: z.string().min(1).default('DATABASE_URL'),
          allowRemote: z.boolean().optional(),
        })
        .optional(),
      /** Lets get_config show values, not only names. */
      configValues: z.boolean().optional(),
    })
    .optional(),
});

export type Config = z.infer<typeof configSchema>;

export function parseJsonObject(text: string, file: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${file} must contain a JSON object`);
  }
  return value as Record<string, unknown>;
}

export function loadConfig(root: string): Config | undefined {
  const text = readText(join(root, CONFIG_FILE));
  if (text === undefined) return undefined;
  const result = configSchema.safeParse(parseJsonObject(text, CONFIG_FILE));
  if (!result.success) {
    throw new Error(`Invalid ${CONFIG_FILE}:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
