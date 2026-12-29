import { mkdirSync, readFileSync, rmSync, rmdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** A planned write. `content: null` deletes the file. */
export interface FileChange {
  path: string;
  content: string | null;
}

export function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export const toLf = (text: string): string => text.replaceAll('\r\n', '\n');

/** Whether applying the change would alter the disk. */
export const isPending = ({ path, content }: FileChange): boolean =>
  readText(path) !== (content ?? undefined);

/** Applies changes and returns the paths that actually differed on disk. */
export function applyChanges(changes: FileChange[]): string[] {
  const changed: string[] = [];
  for (const change of changes) {
    if (!isPending(change)) continue;
    const { path, content } = change;
    const dir = dirname(path);
    if (content === null) {
      rmSync(path);
      if (readdirSync(dir).length === 0) rmdirSync(dir);
    } else {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, content);
    }
    changed.push(path);
  }
  return changed;
}
