import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addMcpServer,
  addMcpServerToml,
  applyChanges,
  isUntouched,
  loadConfig,
  parseFrontmatter,
  planSkills,
  readText,
  resolveVersion,
  selectGuidelines,
  selectSkills,
  stampSkill,
} from '../src/index.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-core-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function write(path: string, content: string) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

describe('loadConfig', () => {
  it('returns undefined when missing, fills defaults and keeps unknown keys', () => {
    expect(loadConfig(root)).toBeUndefined();
    write('nest-dev-mcp.json', '{"agents":["claude-code"],"custom":1}');
    expect(loadConfig(root)).toEqual({
      agents: ['claude-code'],
      guidelines: true,
      skills: true,
      rules: true,
      custom: 1,
    });
  });

  it('reports bad JSON and bad values', () => {
    write('nest-dev-mcp.json', '{');
    expect(() => loadConfig(root)).toThrow(/not valid JSON/);
    write('nest-dev-mcp.json', '{"agents":"claude-code"}');
    expect(() => loadConfig(root)).toThrow(/agents/);
  });
});

describe('addMcpServer', () => {
  const entry = { command: 'node', args: ['x.js'] };

  it('creates the file and keeps other servers, keys and indentation', () => {
    expect(JSON.parse(addMcpServer(undefined, 'nb', entry, 'f'))).toEqual({
      mcpServers: { nb: entry },
    });
    const existing = '{\n\t"other": true,\n\t"mcpServers": {\n\t\t"db": {"command":"db"}\n\t}\n}\n';
    const result = addMcpServer(existing, 'nb', entry, 'f');
    expect(JSON.parse(result)).toEqual({
      other: true,
      mcpServers: { db: { command: 'db' }, nb: entry },
    });
    expect(result).toContain('\n\t"other"');
  });

  it('leaves an existing entry byte for byte', () => {
    const existing = '{"mcpServers":{"nb":{"command":"custom"}}}';
    expect(addMcpServer(existing, 'nb', entry, 'f')).toBe(existing);
  });

  it('refuses to replace malformed files', () => {
    expect(() => addMcpServer('{oops', 'nb', entry, 'f')).toThrow(/not valid JSON/);
    expect(() => addMcpServer('{"mcpServers":[]}', 'nb', entry, 'f')).toThrow(/must be an object/);
  });
});

describe('addMcpServerToml', () => {
  const add = (existing?: string) =>
    addMcpServerToml(existing, 'nest-dev-mcp', { command: 'node', args: ['x.js', 'mcp'] }, 'f');
  const table = '[mcp_servers.nest-dev-mcp]\ncommand = "node"\nargs = [ "x.js", "mcp" ]\n';

  it('creates the file, or appends and keeps the rest byte for byte', () => {
    expect(add()).toBe(table);
    const existing = '# mine\nmodel   =  "x"\n\n[mcp_servers.db]\ncommand = "db"';
    expect(add(existing)).toBe(`${existing}\n\n${table}`);
    expect(add('a = 1\r\n')).toBe(`a = 1\r\n\r\n${table.replaceAll('\n', '\r\n')}`);
    expect(add(add(existing))).toBe(add(existing));
  });

  it.each([
    '[mcp_servers."nest-dev-mcp"]\ncommand = "custom"\n',
    'mcp_servers.nest-dev-mcp.command = "custom"\n',
    'mcp_servers = { nest-dev-mcp = { command = "custom" } }\n',
  ])('leaves an existing entry alone: %s', (existing) => {
    expect(add(existing)).toBe(existing);
  });

  it('refuses files it cannot extend', () => {
    expect(() => add('a = ')).toThrow(/f is not valid TOML/);
    expect(() => add('mcp_servers = { db = { command = "db" } }\n')).toThrow(/\[mcp_servers\.x\]/);
  });
});

describe('parseFrontmatter', () => {
  it('reads quoted and nested values and strips the header', () => {
    const text = "---\nname: a\nmetadata:\n  package: '@nestjs/core'\n---\nbody\n";
    expect(parseFrontmatter(text)).toEqual({
      meta: { name: 'a', package: '@nestjs/core' },
      body: 'body\n',
    });
    expect(parseFrontmatter('plain')).toEqual({ meta: {}, body: 'plain' });
  });
});

describe('resource selection', () => {
  const ids = (list: { id: string }[]) => list.map((r) => r.id);

  beforeEach(() => {
    write('package.json', '{"dependencies":{"a":"^11.0.0"}}');
    write('res/guidelines/z.md', '---\npackage: a\nversionRange: ^11\norder: 1\n---\nz');
    write('res/guidelines/x/old.md', '---\npackage: a\nversionRange: ^10\n---\nold');
    write('res/guidelines/b.md', '---\npackage: b\n---\nb');
    write('res/guidelines/any.md', 'any');
  });

  it('filters by dependency and version, then sorts by order', () => {
    expect(ids(selectGuidelines(root, join(root, 'res')))).toEqual(['z.md', 'any.md']);
  });

  it('prefers the installed version over the package.json range', () => {
    expect(resolveVersion(root, 'a')).toBe('11.0.0');
    write('node_modules/a/package.json', '{"version":"10.4.0"}');
    expect(resolveVersion(root, 'a')).toBe('10.4.0');
    expect(ids(selectGuidelines(root, join(root, 'res')))).toEqual(['any.md', 'x/old.md']);
  });

  it('lets .ai files override by path, inheriting the built-in targeting', () => {
    write('.ai/guidelines/z.md', 'mine');
    write('.ai/guidelines/b.md', 'still needs package b');
    const selected = selectGuidelines(root, join(root, 'res'));
    expect(ids(selected)).toEqual(['z.md', 'any.md']);
    expect(selected[0]?.body).toBe('mine');
  });

  it('rejects skills without the required frontmatter', () => {
    write('res/skills/bad/SKILL.md', '---\nname: bad\n---\n');
    expect(() => selectSkills(root, join(root, 'res'))).toThrow(/"name" and "description"/);
  });
});

describe('planSkills', () => {
  const skill = (id: string, raw: string) => ({ id, raw, body: raw, meta: {} });
  const run = (...skills: ReturnType<typeof skill>[]) => {
    const { changes, warnings } = planSkills(join(root, 'skills'), skills);
    return { changed: applyChanges(changes).length, warnings: warnings.length };
  };

  it('installs, is idempotent, updates and removes its own files', () => {
    expect(run(skill('a', 'v1'))).toEqual({ changed: 1, warnings: 0 });
    expect(run(skill('a', 'v1'))).toEqual({ changed: 0, warnings: 0 });
    expect(run(skill('a', 'v2'))).toEqual({ changed: 1, warnings: 0 });
    expect(run()).toEqual({ changed: 1, warnings: 0 });
    expect(readText(join(root, 'skills/a/SKILL.md'))).toBeUndefined();
  });

  it('never overwrites or removes user-written or user-edited skills', () => {
    write('skills/mine/SKILL.md', 'handwritten');
    write('skills/a/SKILL.md', `edited\n${stampSkill('v1')}`);
    expect(run(skill('a', 'v2'), skill('mine', 'x'))).toEqual({ changed: 0, warnings: 2 });
    expect(run()).toEqual({ changed: 0, warnings: 0 });
    expect(readText(join(root, 'skills/mine/SKILL.md'))).toBe('handwritten');
  });

  it('treats a CRLF checkout as untouched', () => {
    const crlf = stampSkill('a\nb').replaceAll('\n', '\r\n');
    expect(isUntouched(crlf)).toBe(true);
    write('skills/a/SKILL.md', crlf);
    expect(run(skill('a', 'a\nb'))).toEqual({ changed: 0, warnings: 0 });
  });
});
