import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerAgent } from '@nest-dev-mcp/agents';

/**
 * Runs the plugins listed in nest-dev-mcp.json. They receive `registerAgent` as an argument,
 * because a plugin importing it could load a second copy of @nest-dev-mcp/agents.
 */
export async function loadPlugins(root: string, plugins: string[] = []): Promise<void> {
  const { resolve } = createRequire(join(root, 'package.json'));
  for (const name of plugins) {
    try {
      const module = await import(pathToFileURL(resolve(name)).href);
      const plugin = module.default?.default ?? module.default;
      if (typeof plugin !== 'function') throw new Error('its default export is not a function');
      await plugin({ registerAgent });
    } catch (error) {
      throw new Error(`Plugin "${name}" failed: ${(error as Error).message}`, { cause: error });
    }
  }
}
