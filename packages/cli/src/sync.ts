import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { getAgent } from '@nest-boost/agents';
import {
  addMcpServer,
  addMcpServerToml,
  applyChanges,
  CONFIG_FILE,
  type Config,
  type FileChange,
  planSkills,
  readText,
  selectGuidelines,
  selectSkills,
  upsertBlock,
} from '@nest-boost/core';

// Run the local install directly: no npx, so nothing is fetched from the registry
// and Windows needs no `cmd /c` wrapper. See docs/decisions/001.
const CLI_ENTRY = 'node_modules/@nest-boost/cli/dist/index.js';

const resourcesDir = dirname(
  createRequire(import.meta.url).resolve('@nest-boost/resources/package.json'),
);

export interface SyncResult {
  changed: string[];
  warnings: string[];
}

function planConfig(root: string, config: Config): FileChange[] {
  const path = join(root, CONFIG_FILE);
  const existing = readText(path);
  // Unchanged settings keep the user's formatting.
  if (existing && isDeepStrictEqual(JSON.parse(existing.replace(/^\uFEFF/, '')), config)) return [];
  return [{ path, content: `${JSON.stringify(config, null, 2)}\n` }];
}

/** Brings generated files in line with the config. Plans everything first, so an error writes nothing. */
export function sync(root: string, config: Config, options = { writeConfig: false }): SyncResult {
  const changes = options.writeConfig ? planConfig(root, config) : [];
  const warnings: string[] = [];
  const agents = config.agents.map(getAgent);

  const guidelines = config.guidelines ? selectGuidelines(root, resourcesDir) : [];
  if (config.guidelines && guidelines.length === 0) {
    warnings.push('No guidelines match this project. NestJS 10, 11 and 12 are supported.');
  }
  const skills = config.skills ? selectSkills(root, resourcesDir) : [];

  // Several agents share files such as AGENTS.md. Each file is planned once.
  const planned = new Set<string>();
  const isNew = (path: string) => !planned.has(path) && Boolean(planned.add(path));

  for (const agent of agents) {
    const guidelinesTarget = agent.supportsGuidelines?.(root);
    if (guidelinesTarget && guidelines.length > 0 && isNew(join(root, guidelinesTarget.file))) {
      const path = join(root, guidelinesTarget.file);
      const body = guidelines.map((g) => g.body.trim()).join('\n\n');
      try {
        changes.push({ path, content: upsertBlock(readText(path), body) });
      } catch (error) {
        throw new Error(`${guidelinesTarget.file}: ${(error as Error).message}`, { cause: error });
      }
    }

    const skillsTarget = agent.supportsSkills?.();
    if (skillsTarget && config.skills && isNew(join(root, skillsTarget.dir))) {
      const plan = planSkills(join(root, skillsTarget.dir), skills);
      changes.push(...plan.changes);
      warnings.push(...plan.warnings);
    }

    const mcpTarget = agent.supportsMcp?.();
    if (mcpTarget && config.mcp && isNew(join(root, mcpTarget.file))) {
      const path = join(root, mcpTarget.file);
      const { projectRoot } = mcpTarget;
      const args = projectRoot
        ? [`${projectRoot}/${CLI_ENTRY}`, 'mcp', projectRoot]
        : [CLI_ENTRY, 'mcp'];
      const entry = { command: 'node', args };
      const add = mcpTarget.format === 'toml' ? addMcpServerToml : addMcpServer;
      const content = add(readText(path), 'nest-boost', entry, mcpTarget.file);
      changes.push({ path, content });
    }
  }

  if (config.mcp && !existsSync(join(root, CLI_ENTRY))) {
    warnings.push('The MCP server needs @nest-boost/cli installed as a devDependency here.');
  }

  const changed = applyChanges(changes).map((path) => relative(root, path).replaceAll('\\', '/'));
  return { changed, warnings };
}
