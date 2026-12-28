import { fork } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '@nest-boost/core';
import type { IntrospectResult, Snapshot } from './snapshot.js';

const TIMEOUT_MS = 30_000;
const SCRIPT = fileURLToPath(new URL('./introspect.js', import.meta.url));

/** Maps `src/app.module.ts` to its build output. JavaScript entries are used as they are. */
export function findCompiledEntry(root: string, entry: string): string {
  const source = resolve(root, entry);
  if (!/\.[cm]?ts$/.test(entry)) {
    if (existsSync(source)) return source;
    throw new Error(`mcp.entry "${entry}" does not exist.`);
  }
  const compiled = relative(root, source).replaceAll('\\', '/').replace(/ts$/, 'js');
  const candidates = [`dist/${compiled.replace(/^src\//, '')}`, `dist/${compiled}`];
  const found = candidates.map((path) => join(root, path)).find((path) => existsSync(path));
  if (found) return found;
  throw new Error(
    `No build output for ${entry} (looked for ${candidates.join(', ')}). ` +
      'Build the app first, or set mcp.entry in nest-boost.json to the compiled .js file.',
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

function runIntrospect(root: string, entry: string, exportName: string): Promise<Snapshot> {
  return new Promise((resolvePromise, reject) => {
    // The app's stdout goes to our stderr: our stdout carries the MCP protocol.
    const child = fork(SCRIPT, [entry, exportName], {
      cwd: root,
      execArgv: [],
      stdio: ['ignore', 2, 2, 'ipc'],
      timeout: TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    child.once('message', (result: IntrospectResult) => {
      if ('snapshot' in result) resolvePromise(result.snapshot);
      else reject(new Error(`The app could not be loaded.\n${result.error}`));
    });
    child.once('error', reject);
    // After a message this is a no-op, because the promise is already settled.
    child.once('close', (code, signal) =>
      reject(
        new Error(
          signal
            ? `Loading the app was stopped (${signal}). The limit is ${TIMEOUT_MS / 1000} seconds.`
            : `The app exited with code ${code} while loading. Run it directly to see why.`,
        ),
      ),
    );
  });
}

export interface InspectResult {
  snapshot: Snapshot;
  warning?: string;
}

/** Returns a function that describes the app, reloading it only after a rebuild. */
export function createInspector(root: string): () => Promise<InspectResult> {
  let cache: { key: string; snapshot: Promise<Snapshot> } | undefined;

  return async () => {
    const mcp = loadConfig(root)?.mcp;
    const entry = mcp?.entry ?? 'src/app.module.ts';
    const exportName = mcp?.exportName ?? 'AppModule';
    const compiled = findCompiledEntry(root, entry);
    const builtAt = newestMtime(dirname(compiled), (name) => /\.[cm]?js$/.test(name));

    const key = `${compiled}|${exportName}|${builtAt}`;
    if (cache?.key !== key) {
      const current = { key, snapshot: runIntrospect(root, compiled, exportName) };
      cache = current;
      // Do not remember failures: the cause may be outside the build, such as an env variable.
      current.snapshot.catch(() => {
        if (cache === current) cache = undefined;
      });
    }
    const snapshot = await cache.snapshot;

    const source = resolve(root, entry);
    const isSource = (name: string) => extname(name) === '.ts' && !/\.(spec|test)\.ts$/.test(name);
    const stale =
      compiled !== source && existsSync(source) && newestMtime(dirname(source), isSource) > builtAt;
    return stale
      ? {
          snapshot,
          warning: 'Source files changed after the last build. Rebuild for current data.',
        }
      : { snapshot };
  };
}
