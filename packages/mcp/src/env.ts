import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { loadConfig, readText } from '@nest-dev-mcp/core';
import { isSecretVariable, redact } from './redact.js';

const isExample = (file: string) => /\.(example|sample|template|dist)$/.test(file);

function readEnv(root: string, file: string): Record<string, string> {
  return parseEnv(readText(join(root, file)) ?? '') as Record<string, string>;
}

/** Looks a variable up as @nestjs/config does: the environment first, then `.env`. */
export function lookupEnv(root: string, name: string): string | undefined {
  const file = readEnv(root, '.env');
  const read = (key: string) => process.env[key] ?? file[key];
  return read(name)?.replace(/\$\{(\w+)\}/g, (_match, key: string) => read(key) ?? '');
}

export function getConfig(root: string) {
  const showValues = loadConfig(root)?.mcp?.configValues === true;
  const names = readdirSync(root, { withFileTypes: true })
    .filter((item) => !item.isDirectory() && /^\.env(\.|$)/.test(item.name))
    .map((item) => item.name);
  if (names.length === 0) return 'No .env files in the project folder.';

  const files = names.map((file) => ({ file, values: readEnv(root, file) }));
  const isSet = (name: string) =>
    Boolean(process.env[name]) || files.some((f) => !isExample(f.file) && f.values[name]);
  const expected = files.filter((f) => isExample(f.file)).flatMap((f) => Object.keys(f.values));
  return {
    files: files.map(({ file, values }) => {
      const entries = Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1));
      const empty = entries.filter(([, value]) => !value).map(([name]) => name);
      const set = entries.filter(([, value]) => value);
      return {
        file,
        set: showValues
          ? Object.fromEntries(
              set.map(([name, value]) => [
                name,
                isSecretVariable(name) ? '[redacted]' : redact(value),
              ]),
            )
          : set.map(([name]) => name),
        ...(empty.length > 0 && { empty }),
      };
    }),
    missing: [...new Set(expected)].filter((name) => !isSet(name)).sort(),
  };
}
