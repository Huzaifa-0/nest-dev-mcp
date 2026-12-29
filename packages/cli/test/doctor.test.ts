import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';

// Runs the built CLI, so `pnpm build` must come first.
const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const example = fileURLToPath(new URL('../../../examples/basic-nest-app/', import.meta.url));

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-boost-doctor-'));
  for (const item of ['package.json', 'src', 'dist']) {
    cpSync(join(example, item), join(root, item), { recursive: true });
  }
  symlinkSync(join(example, 'node_modules'), join(root, 'node_modules'), 'junction');
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });

it('accepts a working project and changes nothing', () => {
  expect(run('install', '--yes').status).toBe(0);
  const { stdout, status } = run('doctor');
  expect(stdout).toMatch(/^ok +NestJS \d+/);
  expect(stdout).toContain('Generated files are up to date.');
  expect(stdout).toContain('The MCP server starts.');
  expect(stdout).toContain('The app loads: 2 modules');
  expect(stdout).not.toContain('FAIL');
  expect(status).toBe(0);

  writeFileSync(join(root, 'CLAUDE.md'), 'mine');
  expect(run('doctor').stdout).toMatch(/warn +Run `nest-boost update`.*CLAUDE\.md/);
  expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).toBe('mine');
});

it('explains what is broken, all at once', () => {
  expect(run('doctor').stdout).toContain('Run `nest-boost install` first');
  rmSync(join(root, 'dist'), { recursive: true });
  const mcp = { database: { urlEnv: 'MISSING_URL' } };
  writeFileSync(join(root, 'nest-boost.json'), JSON.stringify({ agents: ['nobody'], mcp }));
  const { stdout, status } = run('doctor');
  expect(stdout).toMatch(/FAIL +Unknown agent "nobody"/);
  expect(stdout).toMatch(/FAIL +No build output/);
  expect(stdout).toMatch(/FAIL +database_query does not work: MISSING_URL is not set/);
  expect(status).toBe(1);
});
