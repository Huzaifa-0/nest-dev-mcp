import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { type FileChange, readText, toLf } from './files.js';
import type { Resource } from './resources.js';

const STAMP = /\n\n<!-- nest-dev-mcp:managed sha256=([0-9a-f]{64}) -->\n?$/;

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** Marks a skill as generated. The hash lets us tell our own output from a file the user edited. */
export function stampSkill(raw: string): string {
  const body = toLf(raw).trimEnd();
  return `${body}\n\n<!-- nest-dev-mcp:managed sha256=${sha256(body)} -->\n`;
}

export function isUntouched(text: string): boolean {
  const lf = toLf(text);
  const match = STAMP.exec(lf);
  return match !== null && sha256(lf.slice(0, match.index)) === match[1];
}

/** Plans skill writes. Files the user wrote or edited are reported, never overwritten or removed. */
export function planSkills(
  dir: string,
  skills: Resource[],
): { changes: FileChange[]; warnings: string[] } {
  const changes: FileChange[] = [];
  const warnings: string[] = [];

  for (const skill of skills) {
    const path = join(dir, skill.id, 'SKILL.md');
    const existing = readText(path);
    const content = stampSkill(skill.raw);
    if (existing === undefined || isUntouched(existing)) {
      // Compare as LF so a git CRLF checkout does not count as a change.
      if (existing === undefined || toLf(existing) !== content) changes.push({ path, content });
    } else {
      warnings.push(
        `${path} has your own content, left as is. Put custom versions in .ai/skills/${skill.id}/SKILL.md`,
      );
    }
  }

  const wanted = new Set(skills.map((s) => s.id));
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (wanted.has(name)) continue;
    const path = join(dir, name, 'SKILL.md');
    if (existsSync(path) && isUntouched(readText(path) ?? ''))
      changes.push({ path, content: null });
  }
  return { changes, warnings };
}
