import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { claudeCode, getAgent } from '../src/index.js';

it('looks agents up by id', () => {
  expect(getAgent('claude-code')).toBe(claudeCode);
  expect(() => getAgent('nope')).toThrow(/Unknown agent "nope".*claude-code/);
});

it('detects Claude Code from its project files', () => {
  const root = mkdtempSync(join(tmpdir(), 'nest-boost-agents-'));
  try {
    expect(claudeCode.detect(root)).toBe(false);
    mkdirSync(join(root, '.claude'));
    expect(claudeCode.detect(root)).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
