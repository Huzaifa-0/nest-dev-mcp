import { parse, stringify } from 'smol-toml';
import { toLf } from './files.js';
import type { McpServerEntry } from './mcp-json.js';

function parseToml(text: string, file: string): Record<string, unknown> {
  try {
    return parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${file} is not valid TOML: ${(error as Error).message}`, { cause: error });
  }
}

/** Appends the server if it is missing. Existing text, comments included, is never rewritten. */
export function addMcpServerToml(
  existing: string | undefined,
  name: string,
  entry: McpServerEntry,
  file: string,
): string {
  const text = existing ?? '';
  const servers = parseToml(text, file).mcp_servers ?? {};
  if (typeof servers === 'object' && Object.hasOwn(servers, name)) return text;

  const table = `${stringify({ mcp_servers: { [name]: entry } }).trim()}\n`;
  if (text.trim() === '') return table;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const gap = text.endsWith('\n') ? eol : eol + eol;
  const result = text + gap + toLf(table).replaceAll('\n', eol);
  try {
    parse(result.replace(/^\uFEFF/, ''));
  } catch (error) {
    // An inline `mcp_servers = { ... }` cannot be extended by a later table.
    throw new Error(
      `Cannot add a server to "mcp_servers" in ${file}. Write it as [mcp_servers.x] tables.`,
      { cause: error },
    );
  }
  return result;
}
