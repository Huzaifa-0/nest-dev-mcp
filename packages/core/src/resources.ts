import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import semver from 'semver';
import { parseJsonObject } from './config.js';
import { readText, toLf } from './files.js';

export interface Resource {
  /** Guideline path (`nestjs/core.md`) or skill directory name. */
  id: string;
  meta: Record<string, string>;
  /** Content without frontmatter. */
  body: string;
  /** Full file content, LF line endings. */
  raw: string;
}

// ponytail: reads `key: value` lines only (nested maps are flattened). Swap in a YAML
// parser when a field needs lists, i.e. `paths` in M6 rules.
export function parseFrontmatter(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of (match[1] ?? '').split('\n')) {
    const pair = /^\s*([\w-]+):\s*(.+?)\s*$/.exec(line);
    if (pair?.[1] && pair[2]) meta[pair[1]] = pair[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return { meta, body: text.slice(match[0].length) };
}

function toResource(id: string, path: string): Resource {
  const raw = toLf(readText(path) ?? '').replace(/^\uFEFF/, '');
  return { id, raw, ...parseFrontmatter(raw) };
}

function discoverGuidelines(dir: string): Resource[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.md'))
    .map((path) => toResource(path.replaceAll('\\', '/'), join(dir, path)));
}

function discoverSkills(dir: string): Resource[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, 'SKILL.md')))
    .map((name) => {
      const path = join(dir, name, 'SKILL.md');
      const skill = toResource(name, path);
      if (!skill.meta.name || !skill.meta.description) {
        throw new Error(`${path} needs "name" and "description" frontmatter`);
      }
      return skill;
    });
}

/** Installed version, falling back to the lowest version the package.json range allows. */
export function resolveVersion(root: string, name: string): string | undefined {
  for (let dir = root; ; dir = dirname(dir)) {
    const file = join(dir, 'node_modules', name, 'package.json');
    const text = readText(file);
    if (text) return String(parseJsonObject(text, file).version);
    if (dir === dirname(dir)) break;
  }
  try {
    return semver.minVersion(projectDependencies(root)[name] ?? '')?.version;
  } catch {
    return undefined; // `latest`, `workspace:*`, git URLs, ...
  }
}

/** Direct dependencies, without those of parent folders. */
export function projectDependencies(root: string): Record<string, string> {
  const file = join(root, 'package.json');
  const pkg = parseJsonObject(readText(file) ?? '{}', file);
  return {
    ...(pkg.devDependencies as Record<string, string> | undefined),
    ...(pkg.dependencies as Record<string, string> | undefined),
  };
}

function applies(root: string, { meta }: Resource): boolean {
  if (!meta.package) return true;
  if (!Object.hasOwn(projectDependencies(root), meta.package)) return false;
  const version = resolveVersion(root, meta.package);
  if (!meta.versionRange || !version) return true;
  return semver.satisfies(version, meta.versionRange, { includePrerelease: true });
}

/** User files replace built-ins with the same id and inherit any targeting they do not restate. */
function select(root: string, builtIn: Resource[], overrides: Resource[]): Resource[] {
  const byId = new Map(builtIn.map((r) => [r.id, r]));
  for (const r of overrides) {
    byId.set(r.id, { ...r, meta: { ...byId.get(r.id)?.meta, ...r.meta } });
  }
  return [...byId.values()]
    .filter((r) => applies(root, r))
    .sort(
      (a, b) => Number(a.meta.order ?? 100) - Number(b.meta.order ?? 100) || (a.id < b.id ? -1 : 1),
    );
}

export function selectGuidelines(root: string, resourcesDir: string): Resource[] {
  return select(
    root,
    discoverGuidelines(join(resourcesDir, 'guidelines')),
    discoverGuidelines(join(root, '.ai/guidelines')),
  );
}

export function selectSkills(root: string, resourcesDir: string): Resource[] {
  return select(
    root,
    discoverSkills(join(resourcesDir, 'skills')),
    discoverSkills(join(root, '.ai/skills')),
  );
}
