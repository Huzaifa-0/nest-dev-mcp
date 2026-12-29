import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Agent, BLOCK_START, readText } from '@nest-dev-mcp/core';

// Sources and the reasons behind each path: docs/decisions/007-agent-files.md
const AGENTS_MD = 'AGENTS.md';
const SHARED_SKILLS = '.agents/skills';

const hasAny = (root: string, paths: string[]) => paths.some((p) => existsSync(join(root, p)));

/** The project folder and its parents up to the git root, or only the project outside a repository. */
function foldersToGitRoot(root: string): string[] {
  const folders = [root];
  for (let dir = root; !existsSync(join(dir, '.git')); folders.push(dir)) {
    if (dirname(dir) === dir) return [root];
    dir = dirname(dir);
  }
  return folders;
}

/** `nest new` writes a CLAUDE.md that only imports AGENTS.md. Writing to both would load the text twice. */
function importsAgentsMd(root: string, file: string): boolean {
  const own = readText(join(root, file)) ?? '';
  return /^@(\.\/)?AGENTS\.md\s*$/m.test(own) && !own.includes(BLOCK_START);
}

export const claudeCode: Agent = {
  id: 'claude-code',
  displayName: 'Claude Code',
  detect: (root) => hasAny(root, ['.claude', 'CLAUDE.md']),
  // Claude Code stops reading AGENTS.md once a CLAUDE.md exists, so creating one would hide it.
  supportsGuidelines: (root) => {
    if (importsAgentsMd(root, 'CLAUDE.md')) return { file: AGENTS_MD };
    const readsAgentsMd =
      existsSync(join(root, AGENTS_MD)) &&
      !foldersToGitRoot(root).some((dir) => hasAny(dir, ['CLAUDE.md', '.claude/CLAUDE.md']));
    return { file: readsAgentsMd ? AGENTS_MD : 'CLAUDE.md' };
  },
  supportsMcp: () => ({ file: '.mcp.json', format: 'json' }),
  supportsSkills: () => ({ dir: '.claude/skills' }),
};

export const cursor: Agent = {
  id: 'cursor',
  displayName: 'Cursor',
  detect: (root) => hasAny(root, ['.cursor', '.cursorrules']),
  supportsGuidelines: () => ({ file: AGENTS_MD }),
  supportsMcp: () => ({
    file: '.cursor/mcp.json',
    format: 'json',
    projectRoot: '${workspaceFolder}',
  }),
  supportsSkills: () => ({ dir: SHARED_SKILLS }),
};

export const codex: Agent = {
  id: 'codex',
  displayName: 'Codex',
  detect: (root) => hasAny(root, ['.codex']),
  supportsGuidelines: () => ({ file: AGENTS_MD }),
  supportsMcp: () => ({ file: '.codex/config.toml', format: 'toml' }),
  supportsSkills: () => ({ dir: SHARED_SKILLS }),
};

export const copilot: Agent = {
  id: 'copilot',
  displayName: 'GitHub Copilot',
  detect: (root) =>
    hasAny(root, [
      '.github/copilot-instructions.md',
      '.github/instructions',
      '.github/skills',
      '.github/mcp.json',
    ]),
  supportsGuidelines: () => ({ file: AGENTS_MD }),
  supportsMcp: () => ({ file: '.mcp.json', format: 'json' }),
  supportsSkills: () => ({ dir: SHARED_SKILLS }),
};

// Junie reads only the first of these that exists.
const JUNIE_GUIDELINES = ['.junie/AGENTS.md', AGENTS_MD, '.junie/guidelines.md'];

export const junie: Agent = {
  id: 'junie',
  displayName: 'Junie',
  detect: (root) => hasAny(root, ['.junie']),
  supportsGuidelines: (root) => ({
    file: JUNIE_GUIDELINES.find((file) => existsSync(join(root, file))) ?? AGENTS_MD,
  }),
  supportsMcp: () => ({ file: '.junie/mcp/mcp.json', format: 'json' }),
  supportsSkills: () => ({ dir: SHARED_SKILLS }),
};

const GEMINI_SETTINGS = '.gemini/settings.json';

export const gemini: Agent = {
  id: 'gemini',
  displayName: 'Gemini CLI',
  detect: (root) => hasAny(root, ['.gemini', 'GEMINI.md']),
  // Reads GEMINI.md only, unless its settings name AGENTS.md or GEMINI.md imports it.
  supportsGuidelines: (root) => {
    const settings = readText(join(root, GEMINI_SETTINGS)) ?? '';
    const configured = /"fileName"\s*:\s*(\[[^\]]*\]|"[^"]*")/.exec(settings)?.[1] ?? '';
    const readsAgentsMd = configured.includes(AGENTS_MD) || importsAgentsMd(root, 'GEMINI.md');
    return { file: readsAgentsMd ? AGENTS_MD : 'GEMINI.md' };
  },
  supportsMcp: () => ({ file: GEMINI_SETTINGS, format: 'json' }),
  supportsSkills: () => ({ dir: SHARED_SKILLS }),
};
