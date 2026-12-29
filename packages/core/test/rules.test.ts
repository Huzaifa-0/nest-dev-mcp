import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { applyChanges, planRule, planRulesIndex, readText } from '@nest-dev-mcp/core';
import { afterEach, beforeEach, expect, it } from 'vitest';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-rules-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const read = (file: string) => readText(join(root, '.ai/rules', file));
function write(file: string, content: string) {
  const path = join(root, '.ai/rules', file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}
const record = (glob: string, title: string, note: string) =>
  applyChanges([planRule(root, { glob, title, note }).change]);
const index = () => {
  const { changes, warnings } = planRulesIndex(root);
  applyChanges(changes);
  return { warnings, text: read('index.md') };
};

it('writes a rule and lists it in the index', () => {
  expect(index().text).toBeUndefined();
  record('src/**/*.controller.ts', 'Thin controllers', 'Call one service method.');
  expect(read('thin-controllers.md')).toBe(
    '---\npaths:\n  - src/**/*.controller.ts\n---\n\n# Thin controllers\n\nCall one service method.\n',
  );
  expect(index().text).toContain(
    '- `src/**/*.controller.ts`: [Thin controllers](thin-controllers.md)',
  );
});

it('adds to an existing rule without losing anything, and only once', () => {
  write('dtos.md', '---\n# ours\npaths: ["a/**"]\nowner: team\n---\n\n# DTOs\n\nMine.\n');
  record('{b,c}/**', 'DTOs', 'New note.');
  const once = read('dtos.md');
  for (const part of ['# ours', 'owner: team', 'a/**', '{b,c}/**', 'Mine.\n\nNew note.\n']) {
    expect(once).toContain(part);
  }
  record('{b,c}/**', 'DTOs', 'New note.');
  expect(read('dtos.md')).toBe(once);
  expect(index().text).toContain('`a/**`, `{b,c}/**`: [DTOs](dtos.md)');
});

it('does not narrow a rule that applies to every file', () => {
  write('style.md', '# Style\n\nMine.\n');
  record('src/**', 'Style', 'More.');
  expect(read('style.md')).toBe('# Style\n\nMine.\n\nMore.\n');
});

it('reads the ways people write paths, and reports what it cannot read', () => {
  write('one.md', "---\npaths: 'x/*.ts'\n---\nNo heading");
  write('db/many.md', '---\r\npaths:\r\n  - "**/*.entity.ts"\r\n  - y/**\r\n---\r\n# Many\r\n');
  write('bad.md', '---\npaths: [\n---\n# Bad');
  const { text, warnings } = index();
  expect(text).toContain('`x/*.ts`: [one](one.md)');
  expect(text).toContain('`**/*.entity.ts`, `y/**`: [Many](db/many.md)');
  expect(text).toContain('`**`: [Bad](bad.md)');
  expect(warnings).toEqual([expect.stringContaining('bad.md')]);
  expect(() => record('a/**', 'bad', 'Note')).toThrow(/bad\.md/);
});

it('keeps text around the index and empties it when the last rule is gone', () => {
  write('a.md', '# A');
  write('index.md', 'Our intro\n');
  expect(index().text).toMatch(/^Our intro\n[\s\S]*a\.md/);
  rmSync(join(root, '.ai/rules/a.md'));
  expect(index().text).toMatch(/^Our intro\n[\s\S]*No rules yet/);
});

it.each(['', '../x', '/etc/*', 'C:\\x', 'a\nb'])('refuses the glob %j', (glob) => {
  expect(() => record(glob, 'T', 'n')).toThrow(/glob/);
});

it('never writes outside the rules folder or over the index', () => {
  expect(planRule(root, { glob: '**', title: '../../Evil', note: 'n' }).file).toBe(
    '.ai/rules/evil.md',
  );
  expect(planRule(root, { glob: '**', title: 'Index', note: 'n' }).file).toBe(
    '.ai/rules/index-rule.md',
  );
  expect(() => record('**', '...', 'n')).toThrow(/title/);
});
