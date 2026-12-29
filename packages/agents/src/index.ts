import type { Agent } from '@nest-dev-mcp/core';
import { claudeCode, codex, copilot, cursor, gemini, junie } from './builtin.js';

export type {
  Agent,
  GuidelinesTarget,
  McpTarget,
  PluginApi,
  SkillsTarget,
} from '@nest-dev-mcp/core';
export { claudeCode, codex, copilot, cursor, gemini, junie };

export const agents: Agent[] = [claudeCode, cursor, codex, copilot, junie, gemini];

/** Adds an agent. Plugins receive this function: `export default ({ registerAgent }) => ...`. */
export function registerAgent(agent: Agent): void {
  if (agents.some((a) => a.id === agent.id)) {
    throw new Error(`An agent with the id "${agent.id}" is already registered`);
  }
  agents.push(agent);
}

export function getAgent(id: string): Agent {
  const agent = agents.find((a) => a.id === id);
  if (!agent) {
    throw new Error(`Unknown agent "${id}". Available: ${agents.map((a) => a.id).join(', ')}`);
  }
  return agent;
}
