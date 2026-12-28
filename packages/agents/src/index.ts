import type { Agent } from '@nest-boost/core';
import { claudeCode } from './claude-code.js';

export { claudeCode };

export const agents: Agent[] = [claudeCode];

export function getAgent(id: string): Agent {
  const agent = agents.find((a) => a.id === id);
  if (!agent) {
    throw new Error(`Unknown agent "${id}". Available: ${agents.map((a) => a.id).join(', ')}`);
  }
  return agent;
}
