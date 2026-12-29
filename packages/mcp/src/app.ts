import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, parseJsonObject, readText } from '@nest-dev-mcp/core';
import { runChild } from './child.js';
import type { IntrospectResult, Snapshot } from './snapshot.js';

const DEFAULT_ENTRY = 'src/app.module.ts';
const TIMEOUT_MS = 30_000;
const SCRIPT = fileURLToPath(new URL('./introspect.js', import.meta.url));

export interface App {
  /** Undefined when the project is a single app. */
  name?: string;
  isDefault: boolean;
  /** Where its build output can be, most specific first. */
  outputs: string[];
  /** Folders whose changes make the build outdated. */
  sources: string[];
}

interface CliProject {
  type?: string;
  root?: string;
  sourceRoot?: string;
  entryFile?: string;
}

const slashes = (path: string) => path.replaceAll('\\', '/');

/** Bundled apps have no file for their root module, so the main file is loaded instead. */
function singleApp(root: string, entry: string): App {
  const source = resolve(root, entry);
  if (!/\.[cm]?ts$/.test(entry)) return { isDefault: true, outputs: [entry], sources: [] };
  const compiled = slashes(relative(root, source)).replace(/ts$/, 'js');
  return {
    isDefault: true,
    outputs: [`dist/${compiled.replace(/^src\//, '')}`, `dist/${compiled}`, 'dist/main.js'],
    sources: [slashes(relative(root, dirname(source)))],
  };
}

/** The apps in this project: one, or those of a monorepo. */
export function findApps(root: string): App[] {
  const mcp = loadConfig(root)?.mcp;
  if (mcp?.projects) {
    return Object.entries(mcp.projects).map(([name, output], _index, all) => ({
      name,
      isDefault: all.length === 1,
      outputs: [output],
      sources: [],
    }));
  }

  const file = 'nest-cli.json';
  const cli = parseJsonObject(readText(join(root, file)) ?? '{}', file);
  const projects = Object.entries((cli.projects ?? {}) as Record<string, CliProject>);
  const apps = projects.filter(([, project]) => project.type === 'application');
  if (apps.length === 0) return [singleApp(root, mcp?.entry ?? DEFAULT_ENTRY)];
  const libraries = projects.filter(([, project]) => project.type === 'library');
  return apps.map(([name, project]) => {
    const dir = project.root ?? '';
    const main = `${project.entryFile ?? (cli.entryFile as string | undefined) ?? 'main'}.js`;
    // ponytail: assumes the default outDir. For another one, list the apps in mcp.projects.
    const out = join('dist', dir);
    return {
      name,
      isDefault: apps.length === 1 || dir === cli.root,
      // Without a bundler, tsc repeats the source folders once an app imports a library.
      outputs: [main, join('src', main), join(dir, 'src', main)].map((f) => slashes(join(out, f))),
      sources: [project, ...libraries.map(([, library]) => library)].flatMap(
        ({ sourceRoot }) => sourceRoot ?? [],
      ),
    };
  });
}

function selectApp(apps: App[], project?: string): App {
  const names = apps.map((app) => app.name).join(', ');
  const app = apps.find((a) => (project === undefined ? a.isDefault : a.name === project));
  if (app) return app;
  if (!apps[0]?.name) throw new Error('This is a single app. Leave out "project".');
  throw new Error(
    `${project === undefined ? 'Pass' : 'Unknown'} "project". The apps are: ${names}`,
  );
}

function findOutput(root: string, { name, outputs }: App): string {
  const found = outputs.map((path) => resolve(root, path)).find((path) => existsSync(path));
  if (found) return found;
  throw new Error(
    `No build output${name ? ` for ${name}` : ''} (looked for ${outputs.join(', ')}). ` +
      (name
        ? `Build it first (nest build ${name}), or list the compiled main files in mcp.projects.`
        : 'Build the app first, or set mcp.entry in nest-dev-mcp.json to the compiled .js file.'),
  );
}

function newestMtime(dir: string, include: (name: string) => boolean): number {
  let newest = 0;
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) {
      if (item.name !== 'node_modules') newest = Math.max(newest, newestMtime(path, include));
    } else if (include(item.name)) {
      newest = Math.max(newest, statSync(path).mtimeMs);
    }
  }
  return newest;
}

async function runIntrospect(root: string, entry: string, exportName: string): Promise<Snapshot> {
  const result = await runChild<IntrospectResult>(SCRIPT, {
    cwd: root,
    args: [entry, exportName],
    timeoutMs: TIMEOUT_MS,
    task: 'Loading the app',
  });
  if ('snapshot' in result) return result.snapshot;
  throw new Error(`The app could not be loaded.\n${result.error}`);
}

export interface InspectResult {
  snapshot: Snapshot;
  /** The app of a monorepo that was read. */
  project?: string;
  warning?: string;
}
export type Inspect = (project?: string) => Promise<InspectResult>;

/** Returns a function that describes an app, reloading it only after a rebuild. */
export function createInspector(root: string): Inspect {
  const cache = new Map<string | undefined, { key: string; snapshot: Promise<Snapshot> }>();

  return async (project) => {
    const app = selectApp(findApps(root), project);
    const exportName = loadConfig(root)?.mcp?.exportName ?? 'AppModule';
    const compiled = findOutput(root, app);
    const builtAt = newestMtime(dirname(compiled), (name) => /\.[cm]?js$/.test(name));

    const key = `${compiled}|${exportName}|${builtAt}`;
    let current = cache.get(app.name);
    if (current?.key !== key) {
      const added = { key, snapshot: runIntrospect(root, compiled, exportName) };
      cache.set(app.name, added);
      // Do not remember failures: the cause may be outside the build, such as an env variable.
      added.snapshot.catch(() => {
        if (cache.get(app.name) === added) cache.delete(app.name);
      });
      current = added;
    }
    const snapshot = await current.snapshot;

    const isSource = (name: string) => extname(name) === '.ts' && !/\.(spec|test)\.ts$/.test(name);
    const stale = app.sources
      .map((dir) => resolve(root, dir))
      .some((dir) => existsSync(dir) && newestMtime(dir, isSource) > builtAt);
    return {
      snapshot,
      ...(app.name && { project: app.name }),
      ...(stale && {
        warning: 'Source files changed after the last build. Rebuild for current data.',
      }),
    };
  };
}
