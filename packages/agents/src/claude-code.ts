import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Agent } from '@nest-boost/core';

export const claudeCode: Agent = {
  id: 'claude-code',
  displayName: 'Claude Code',
  detect: (root) => ['.claude', 'CLAUDE.md'].some((path) => existsSync(join(root, path))),
  supportsGuidelines: () => ({ file: 'CLAUDE.md' }),
  supportsMcp: () => ({ file: '.mcp.json', format: 'json' }),
  supportsSkills: () => ({ dir: '.claude/skills' }),
};
