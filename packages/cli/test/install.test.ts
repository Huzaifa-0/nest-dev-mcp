import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Runs the built CLI, so `pnpm build` must come first.
const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const example = fileURLToPath(new URL('../../../examples/basic-nest-app/', import.meta.url));

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-cli-'));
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
  expect(result.stderr).not.toContain('nest-dev-mcp:');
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
  expect(stdout.includes('nestjs-guards/SKILL.md')).toBe(supported);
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

describe('several agents', () => {
  const configure = (config: object) =>
    writeFileSync(join(root, 'nest-dev-mcp.json'), JSON.stringify({ mcp: {}, ...config }));
  const all = ['claude-code', 'cursor', 'codex', 'copilot', 'junie'];

  it('writes each shared file once and changes nothing the second time', () => {
    configure({ agents: all });
    const files = run('install', '--yes').stdout.trim().split('\n');
    expect(files.filter((f) => !f.includes('/skills/')).sort()).toEqual(
      [
        'updated nest-dev-mcp.json',
        'updated CLAUDE.md',
        'updated AGENTS.md',
        'updated .mcp.json',
        'updated .cursor/mcp.json',
        'updated .codex/config.toml',
        'updated .junie/mcp/mcp.json',
      ].sort(),
    );
    expect(new Set(files).size).toBe(files.length);
    expect(read('AGENTS.md')).toBe(read('CLAUDE.md'));
    expect(read('.agents/skills/nestjs-testing-jest/SKILL.md')).toBe(
      read('.claude/skills/nestjs-testing-jest/SKILL.md'),
    );
    expect(read('.cursor/mcp.json')).toMatchInlineSnapshot(`
      "{
        "mcpServers": {
          "nest-dev-mcp": {
            "command": "node",
            "args": [
              "\${workspaceFolder}/node_modules/nest-dev-mcp/dist/index.js",
              "mcp",
              "\${workspaceFolder}"
            ]
          }
        }
      }
      "
    `);
    expect(read('.codex/config.toml')).toMatchInlineSnapshot(`
      "[mcp_servers.nest-dev-mcp]
      command = "node"
      args = [ "node_modules/nest-dev-mcp/dist/index.js", "mcp" ]
      "
    `);

    const first = snapshot();
    expect(run('update').stdout).toContain('Already up to date.');
    expect(snapshot()).toEqual(first);
  });

  it('reports a user-edited shared skill once', () => {
    mkdirSync(join(root, '.agents/skills/nestjs-testing-jest'), { recursive: true });
    writeFileSync(join(root, '.agents/skills/nestjs-testing-jest/SKILL.md'), 'mine');
    configure({ agents: ['cursor', 'codex', 'copilot', 'junie'] });
    expect(run('install', '--yes').stderr.match(/your own content/g)).toHaveLength(1);
    expect(read('.agents/skills/nestjs-testing-jest/SKILL.md')).toBe('mine');
  });

  it('does not hide an existing AGENTS.md from Claude Code', () => {
    writeFileSync(join(root, 'AGENTS.md'), '# My rules\n');
    run('install', '--yes');
    expect(read('AGENTS.md')).toMatch(/^# My rules\n[^]*## NestJS/);
    expect(snapshot()).not.toHaveProperty('CLAUDE.md');
  });

  it('uses AGENTS.md when CLAUDE.md only imports it, as in projects from nest new', () => {
    writeFileSync(join(root, 'AGENTS.md'), '# Ours\n');
    writeFileSync(join(root, 'CLAUDE.md'), '@AGENTS.md\n');
    configure({ agents: ['claude-code', 'codex'] });
    run('install', '--yes');
    expect(read('CLAUDE.md')).toBe('@AGENTS.md\n');
    expect(read('AGENTS.md').match(/## NestJS/g)).toHaveLength(1);
  });

  it('loads agents from plugins', () => {
    const agent = `{ id: 'mine', displayName: 'Mine', detect: () => false,
      supportsGuidelines: () => ({ file: 'MINE.md' }) }`;
    writeFileSync(
      join(root, 'boost.mjs'),
      `export default ({ registerAgent }) => registerAgent(${agent});`,
    );
    configure({ agents: ['mine'], plugins: ['./boost.mjs'] });
    expect(run('update').stdout).toContain('updated MINE.md');

    configure({ agents: ['mine'], plugins: ['./missing.mjs'] });
    expect(run('update').stderr).toContain('Plugin "./missing.mjs" failed');
  });
});

it('fails clearly without a config, a terminal or a known command', () => {
  expect(run('update').stderr).toContain('nest-dev-mcp install');
  expect(run('install').stderr).toContain('--yes');
  expect(run('bogus').status).toBe(1);
});

it('indexes project rules, unless they are turned off', () => {
  mkdirSync(join(root, '.ai/rules'), { recursive: true });
  writeFileSync(join(root, '.ai/rules/dto.md'), '---\npaths: src/**/*.dto.ts\n---\n# DTOs\n');
  expect(run('install', '--yes').stdout).toContain('updated .ai/rules/index.md');
  expect(read('.ai/rules/index.md')).toContain('- `src/**/*.dto.ts`: [DTOs](dto.md)');
  expect(run('update').stdout).toContain('Already up to date.');

  const config = JSON.parse(read('nest-dev-mcp.json'));
  writeFileSync(join(root, 'nest-dev-mcp.json'), JSON.stringify({ ...config, rules: false }));
  run('update');
  expect(read('CLAUDE.md')).not.toContain('.ai/rules');
  expect(snapshot()).not.toHaveProperty('.claude/skills/nestjs-infer-conventions/SKILL.md');
});
