import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterEach, beforeEach } from 'vitest';

// Runs the built CLI, so `pnpm build` must come first.
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const cli = at('../../cli/dist/index.js');
export const example = at('../../../examples/basic-nest-app/');
export const fixture = (path: string) => at(`./fixtures/${path}`);

export let root: string;
let client: Client | undefined;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-mcp-'));
});
afterEach(async () => {
  await client?.close();
  client = undefined;
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
});

export async function connect(
  cwd: string,
  mode: 'auto' | 'legacy' = 'legacy',
  args: string[] = [],
) {
  await client?.close();
  client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode } });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [cli, 'mcp', ...args],
      cwd,
      stderr: 'ignore',
    }),
  );
  return client;
}

export async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client!.callTool({ name, arguments: args });
  const text = (result.content as { text: string }[])[0]!.text;
  return { isError: result.isError ?? false, text, json: () => JSON.parse(text) };
}

export const useEntry = (entry: string) =>
  writeFileSync(join(root, 'nest-dev-mcp.json'), JSON.stringify({ agents: [], mcp: { entry } }));
