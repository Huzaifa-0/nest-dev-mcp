import type { Agent } from '@nest-boost/core';
import { claudeCode, codex, copilot, cursor, junie } from './builtin.js';

export type { Agent, GuidelinesTarget, McpTarget, SkillsTarget } from '@nest-boost/core';
export { claudeCode, codex, copilot, cursor, junie };

export const agents: Agent[] = [claudeCode, cursor, codex, copilot, junie];

/** Adds an agent. Plugins receive this function: `export default ({ registerAgent }) => ...`. */
export function registerAgent(agent: Agent): void {
  if (agents.some((a) => a.id === agent.id)) {
    throw new Error(`An agent with the id "${agent.id}" is already registered`);
  }
  agents.push(agent);
}

/** The argument a nest-boost plugin's default export is called with. */
export interface PluginApi {
  registerAgent: typeof registerAgent;
}

export function getAgent(id: string): Agent {
  const agent = agents.find((a) => a.id === id);
  if (!agent) {
    throw new Error(`Unknown agent "${id}". Available: ${agents.map((a) => a.id).join(', ')}`);
  }
  return agent;
}
