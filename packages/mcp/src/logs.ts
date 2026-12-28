import { join } from 'node:path';
import { readText } from '@nest-boost/core';
import type { LogEntry } from './logger.js';

/** The newest error or fatal entry, `null` if there is none, `undefined` without a log. */
export function lastError(root: string): LogEntry | null | undefined {
  const files = ['logs.ndjson', 'logs.1.ndjson'].map((name) =>
    readText(join(root, '.nest-boost', name)),
  );
  if (files.every((text) => text === undefined)) return undefined;
  for (const text of files) {
    for (const line of (text ?? '').split('\n').reverse()) {
      try {
        const entry = JSON.parse(line) as LogEntry;
        if (entry.level === 'error' || entry.level === 'fatal') return entry;
      } catch {
        // Blank or half-written line.
      }
    }
  }
  return null;
}
