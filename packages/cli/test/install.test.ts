import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';

// Runs the built CLI, so `pnpm build` must come first.
const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const example = fileURLToPath(new URL('../../../examples/basic-nest-app/', import.meta.url));

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-boost-cli-'));
  cpSync(join(example, 'package.json'), join(root, 'package.json'));
  cpSync(join(example, 'src'), join(root, 'src'), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const snapshot = () =>
  Object.fromEntries(
    readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => statSync(join(root, path)).isFile())
      .map((path) => [path.replaceAll('\\', '/'), read(path)]),
  );

it('generates the Claude Code files', () => {
  const before = snapshot();
  const result = run('install', '--yes');
  expect(result.stderr).not.toContain('nest-boost:');
  expect(result.status).toBe(0);
  const generated = Object.entries(snapshot()).filter(([path]) => !(path in before));
  expect(Object.fromEntries(generated)).toMatchSnapshot();
});

it.each([
  ['10', true],
  ['11', true],
  ['12', true],
  ['13', false],
])('NestJS %s gets built-in guidelines: %s', (major, supported) => {
  const pkg = read('package.json').replace(/("@nestjs\/[\w-]+": )"[^"]+"/g, `$1"^${major}.0.0"`);
  writeFileSync(join(root, 'package.json'), pkg);
  const { stdout, stderr } = run('install', '--yes');
  expect(stdout.includes('updated CLAUDE.md')).toBe(supported);
  expect(stdout.includes('nestjs-testing/SKILL.md')).toBe(supported);
  expect(stderr.includes('No guidelines match')).toBe(!supported);
});

it('produces a zero diff on the second install and on update', () => {
  run('install', '--yes');
  const first = snapshot();
  expect(run('install', '--yes').stdout).toContain('Already up to date.');
  expect(run('update').stdout).toContain('Already up to date.');
  expect(snapshot()).toEqual(first);
});

it('keeps user content and refreshes the managed block on update', () => {
  writeFileSync(join(root, 'CLAUDE.md'), '# My rules\n');
  run('install', '--yes');
  const installed = read('CLAUDE.md');
  expect(installed.startsWith('# My rules\n')).toBe(true);

  writeFileSync(
    join(root, 'CLAUDE.md'),
    `${installed.replace('## NestJS', '## Stale')}\nmy tail\n`,
  );
  expect(run('update').stdout).toContain('updated CLAUDE.md');
  expect(read('CLAUDE.md')).toBe(`${installed}\nmy tail\n`);
});

it('writes nothing when one of the files cannot be merged', () => {
  writeFileSync(join(root, '.mcp.json'), '{broken');
  const before = snapshot();
  const result = run('install', '--yes');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('.mcp.json is not valid JSON');
  expect(snapshot()).toEqual(before);
});

it('fails clearly without a config, a terminal or a known command', () => {
  expect(run('update').stderr).toContain('nest-boost install');
  expect(run('install').stderr).toContain('--yes');
  expect(run('bogus').status).toBe(1);
});
