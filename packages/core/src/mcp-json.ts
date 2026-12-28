import { parseJsonObject } from './config.js';

export interface McpServerEntry {
  command: string;
  args: string[];
}

/** Adds the server if it is missing. An existing entry is the user's to customise, so it is kept. */
export function addMcpServer(
  existing: string | undefined,
  name: string,
  entry: McpServerEntry,
  file: string,
): string {
  const root = existing?.trim() ? parseJsonObject(existing, file) : {};
  const servers = root.mcpServers ?? {};
  if (typeof servers !== 'object' || Array.isArray(servers)) {
    throw new Error(`"mcpServers" in ${file} must be an object`);
  }
  if (existing !== undefined && Object.hasOwn(servers, name)) return existing;

  const indent = existing?.match(/^[ \t]+(?=")/m)?.[0] ?? '  ';
  const json = JSON.stringify({ ...root, mcpServers: { ...servers, [name]: entry } }, null, indent);
  return `${json}\n`;
}
