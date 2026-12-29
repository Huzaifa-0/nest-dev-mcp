import { join } from 'node:path';
import { readText } from '@nest-dev-mcp/core';
import type { LogEntry } from './logger.js';

/** All recorded entries, newest first, or `undefined` without a log. */
function entries(root: string): LogEntry[] | undefined {
  const files = ['logs.ndjson', 'logs.1.ndjson'].map((name) =>
    readText(join(root, '.nest-dev-mcp', name)),
  );
  if (files.every((text) => text === undefined)) return undefined;
  return files.flatMap((text) =>
    (text ?? '')
      .split('\n')
      .reverse()
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as LogEntry];
        } catch {
          return []; // Blank or half-written line.
        }
      }),
  );
}

/** The newest error or fatal entry, `null` if there is none, `undefined` without a log. */
export function lastError(root: string): LogEntry | null | undefined {
  const all = entries(root);
  return all && (all.find((e) => e.level === 'error' || e.level === 'fatal') ?? null);
}

export interface LogFilter {
  level?: string;
  contains?: string;
  limit: number;
}

export function readLogs(root: string, { level, contains, limit }: LogFilter) {
  const text = contains?.toLowerCase();
  return entries(root)
    ?.filter((e) => !level || e.level === level)
    .filter((e) => !text || JSON.stringify(e).toLowerCase().includes(text))
    .slice(0, limit);
}
