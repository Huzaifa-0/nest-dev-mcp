import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as p from '@clack/prompts';
import { agents, claudeCode } from '@nest-dev-mcp/agents';
import { type Config, configSchema, loadConfig, resolveVersion } from '@nest-dev-mcp/core';
import { findApps } from '@nest-dev-mcp/mcp';
import { loadPlugins } from './plugins.js';
import { sync, type SyncResult } from './sync.js';

const DEFAULT_MCP = {
  entry: 'src/app.module.ts',
  exportName: 'AppModule',
  sideEffects: 'safe',
} as const;

function defaultConfig(root: string): Config {
  const detected = agents.filter((a) => a.detect(root)).map((a) => a.id);
  return configSchema.parse({
    agents: detected.length > 0 ? detected : [claudeCode.id],
    mcp: DEFAULT_MCP,
  });
}

const isMonorepo = (root: string) => findApps(root).some((app) => app.name);

async function ask<T>(prompt: Promise<T>): Promise<Exclude<T, symbol>> {
  const answer = await prompt;
  if (p.isCancel(answer)) {
    p.cancel('Nothing was changed.');
    process.exit(130);
  }
  return answer as Exclude<T, symbol>;
}

async function promptConfig(root: string, initial: Config): Promise<Config> {
  const agentIds = await ask(
    p.multiselect({
      message: 'Which agents do you use?',
      options: agents.map((a) => ({ value: a.id, label: a.displayName })),
      initialValues: initial.agents,
    }),
  );
  const features = await ask(
    p.multiselect({
      message: 'What should nest-dev-mcp manage?',
      options: [
        { value: 'guidelines', label: 'Guidelines' },
        { value: 'skills', label: 'Skills' },
        { value: 'rules', label: 'Project rules' },
        { value: 'mcp', label: 'MCP server' },
      ],
      initialValues: ['guidelines', 'skills', 'rules', 'mcp'].filter((f) => Boolean(initial[f])),
    }),
  );

  const { mcp, ...rest } = initial;
  const config: Config = {
    ...rest,
    agents: agentIds,
    guidelines: features.includes('guidelines'),
    skills: features.includes('skills'),
    rules: features.includes('rules'),
  };
  if (features.includes('mcp')) config.mcp = mcp ?? DEFAULT_MCP;
  // The apps of a monorepo are found through nest-cli.json.
  if (config.mcp && !isMonorepo(root)) {
    const current = config.mcp;
    const entry = await ask(
      p.text({
        message: 'Where is your root module?',
        initialValue: current.entry,
        validate: (v) => (v && existsSync(join(root, v)) ? undefined : 'File not found'),
      }),
    );
    config.mcp = { ...current, entry };
  }
  return config;
}

/** Our skills leave out what the official ones, written for NestJS 12, cover better. */
function officialSkillsTip(root: string): string | undefined {
  const isNest12 = resolveVersion(root, '@nestjs/core')?.startsWith('12.');
  const dirs = ['.claude/skills', '.agents/skills', '.cursor/skills'];
  if (!isNest12 || dirs.some((dir) => existsSync(join(root, dir, 'nestjs/SKILL.md')))) return;
  return 'NestJS publishes official skills for version 12 that go well with these: npx @nestjs/skills add --agent all';
}

export async function install(
  root: string,
  options: { yes: boolean },
): Promise<SyncResult & { tip?: string | undefined }> {
  if (!existsSync(join(root, 'package.json'))) {
    throw new Error('No package.json here. Run nest-dev-mcp from your project root.');
  }
  const existing = loadConfig(root);
  await loadPlugins(root, existing?.plugins);
  const initial = existing ?? defaultConfig(root);
  if (!options.yes && !process.stdin.isTTY) {
    throw new Error('Not an interactive terminal. Pass --yes to accept the defaults.');
  }
  const config = options.yes ? initial : await promptConfig(root, initial);
  const result = sync(root, config, { writeConfig: true });
  if (config.mcp && !isMonorepo(root) && !existsSync(join(root, config.mcp.entry))) {
    result.warnings.push(`${config.mcp.entry} does not exist. Set mcp.entry in nest-dev-mcp.json.`);
  }
  return { ...result, tip: config.skills ? officialSkillsTip(root) : undefined };
}

export async function update(root: string): Promise<SyncResult> {
  const config = loadConfig(root);
  if (!config) throw new Error('No nest-dev-mcp.json here. Run `nest-dev-mcp install` first.');
  await loadPlugins(root, config.plugins);
  return sync(root, config);
}
