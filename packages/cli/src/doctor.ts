import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type Config, CONFIG_FILE, loadConfig, readText, resolveVersion } from '@nest-dev-mcp/core';
import { checkDatabase, createInspector, findApps } from '@nest-dev-mcp/mcp';
import { loadPlugins } from './plugins.js';
import { sync } from './sync.js';

export interface Check {
  status: 'ok' | 'warn' | 'fail';
  text: string;
}

const ok = (text: string): Check => ({ status: 'ok', text });
const warn = (text: string): Check => ({ status: 'warn', text });
const fail = (text: string): Check => ({ status: 'fail', text });
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

const SERVER_TIMEOUT_MS = 15_000;

/** Starts the server as an agent does, and waits for its answer to the first MCP message. */
function startServer(root: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [process.argv[1]!, 'mcp'], {
      cwd: root,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const finish = (error?: Error) => {
      clearTimeout(timer);
      child.kill();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('no answer in time')), SERVER_TIMEOUT_MS);
    child.stderr.on('data', (data) => (stderr += data));
    child.stdout.on('data', (data) => {
      stdout += data;
      if (stdout.includes('"serverInfo"')) finish();
    });
    child.on('error', finish);
    child.on('exit', (code) => finish(new Error(stderr.trim() || `it exited with code ${code}`)));
    child.stdin.on('error', () => {}); // The exit event explains it.
    const params = {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'nest-dev-mcp-doctor', version: '1' },
    };
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params })}\n`,
    );
  });
}

async function* checkMcp(root: string, mcp: NonNullable<Config['mcp']>): AsyncGenerator<Check> {
  let apps;
  try {
    apps = findApps(root);
  } catch (error) {
    yield fail(reason(error));
    return;
  }
  try {
    await startServer(root);
    yield ok('The MCP server starts.');
  } catch (error) {
    yield fail(`The MCP server does not start: ${reason(error)}`);
  }

  const inspect = createInspector(root);
  for (const { name } of apps) {
    try {
      const { snapshot, warning } = await inspect(name);
      const { modules, routes } = snapshot;
      const app = name ? `The app ${name}` : 'The app';
      yield ok(`${app} loads: ${modules.length} modules, ${routes.length} routes.`);
      if (warning) yield warn(name ? `${name}: ${warning}` : warning);
    } catch (error) {
      yield fail(reason(error));
    }
  }

  if (mcp.database) {
    try {
      await checkDatabase(root);
      yield ok('The database answers.');
    } catch (error) {
      yield fail(`database_query does not work: ${reason(error)}`);
    }
  }
  if (!existsSync(join(root, '.nest-dev-mcp/logs.ndjson'))) {
    yield warn(
      'No log yet, so last_error and read_logs are empty. See "Recording errors" in the README.',
    );
  }
}

/** Checks everything `install` sets up. Changes nothing. */
export async function* doctor(root: string): AsyncGenerator<Check> {
  const version = resolveVersion(root, '@nestjs/core');
  if (!readText(join(root, 'package.json'))) {
    yield fail('No package.json here. Run nest-dev-mcp from your project root.');
    return;
  }
  if (!version) yield warn('The version of @nestjs/core is unknown. Install your dependencies.');
  else if (/^1[0-2]\./.test(version)) yield ok(`NestJS ${version} is supported.`);
  else yield fail(`NestJS ${version} is not supported. Versions 10, 11 and 12 are.`);

  let config: Config | undefined;
  try {
    config = loadConfig(root);
    if (!config) throw new Error(`No ${CONFIG_FILE} here. Run \`nest-dev-mcp install\` first.`);
    await loadPlugins(root, config.plugins);
    const { changed, warnings } = sync(root, config, { dryRun: true });
    yield ok(`${CONFIG_FILE} is valid. Agents: ${config.agents.join(', ') || 'none'}.`);
    if (changed.length === 0) yield ok('Generated files are up to date.');
    else yield warn(`Run \`nest-dev-mcp update\`. Out of date: ${changed.join(', ')}`);
    for (const warning of warnings) yield warn(warning);
  } catch (error) {
    yield fail(reason(error));
  }
  if (config?.mcp) yield* checkMcp(root, config.mcp);
}
