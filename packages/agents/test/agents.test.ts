import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { agents, claudeCode, gemini, getAgent, junie, registerAgent } from '../src/index.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-agents-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function write(path: string, text = '') {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

it('looks agents up by id and registers new ones once', () => {
  expect(getAgent('claude-code')).toBe(claudeCode);
  expect(() => getAgent('mine')).toThrow(/Unknown agent "mine".*claude-code/);
  const mine = { id: 'mine', displayName: 'Mine', detect: () => false };
  registerAgent(mine);
  expect(getAgent('mine')).toBe(mine);
  expect(() => registerAgent(mine)).toThrow(/already registered/);
});

it.each([
  ['CLAUDE.md', ['claude-code']],
  ['.cursor/rules/a.mdc', ['cursor']],
  ['.codex/config.toml', ['codex']],
  ['.github/copilot-instructions.md', ['copilot']],
  ['.junie/guidelines.md', ['junie']],
  ['.gemini/settings.json', ['gemini']],
  // Used by many projects and agents, so they identify none.
  ['.github/workflows/ci.yml', []],
  ['AGENTS.md', []],
])('%s identifies %j', (path, expected) => {
  write(path);
  expect(agents.filter((a) => a.detect(root)).map((a) => a.id)).toEqual(expected);
});

it.each([
  [[], 'CLAUDE.md'],
  [['app/AGENTS.md'], 'AGENTS.md'],
  [['app/AGENTS.md', 'app/CLAUDE.md'], 'CLAUDE.md'],
  [['app/AGENTS.md', 'app/.claude/CLAUDE.md'], 'CLAUDE.md'],
  [['app/AGENTS.md', 'CLAUDE.md', '.git/HEAD'], 'CLAUDE.md'],
  // Outside a repository, files above the project are not part of it.
  [['app/AGENTS.md', 'CLAUDE.md'], 'AGENTS.md'],
])('with %j, Claude Code reads %s', (files, expected) => {
  mkdirSync(join(root, 'app'));
  files.forEach((file) => write(file));
  expect(claudeCode.supportsGuidelines?.(join(root, 'app'))).toEqual({ file: expected });
});

it.each([
  [[], 'AGENTS.md'],
  [['.junie/guidelines.md'], '.junie/guidelines.md'],
  [['.junie/guidelines.md', 'AGENTS.md'], 'AGENTS.md'],
  [['.junie/AGENTS.md', 'AGENTS.md'], '.junie/AGENTS.md'],
])('with %j, Junie reads %s', (files, expected) => {
  files.forEach((file) => write(file));
  expect(junie.supportsGuidelines?.(root)).toEqual({ file: expected });
});

it('writes to the file Gemini CLI reads', () => {
  const file = () => gemini.supportsGuidelines?.(root).file;
  expect(file()).toBe('GEMINI.md');
  write('GEMINI.md', '# Mine\n@./AGENTS.md\n');
  expect(file()).toBe('AGENTS.md');
  write('GEMINI.md', '# Mine\n');
  expect(file()).toBe('GEMINI.md');
  write('.gemini/settings.json', '{"context": {"fileName": ["AGENTS.md", "GEMINI.md"]}}');
  expect(file()).toBe('AGENTS.md');
});
