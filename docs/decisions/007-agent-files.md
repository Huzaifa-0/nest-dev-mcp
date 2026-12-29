# 007: Which files each agent gets

Status: accepted

Checked against each agent's documentation in December 2026. These locations change often, so check again before editing `packages/agents/src/builtin.ts`.

- **`AGENTS.md` and `.agents/skills` where possible.** Cursor, Codex, Copilot and Junie all read them, so four agents need one copy. Claude Code reads skills only from `.claude/skills`.
- **Never hide the user's instructions.** Claude Code ignores `AGENTS.md` once a `CLAUDE.md` exists in the project or above it. With an `AGENTS.md` and no `CLAUDE.md`, the block goes in `AGENTS.md`. This needs Claude Code 2.1.277 or later. Junie reads only the first of `.junie/AGENTS.md`, `AGENTS.md` and `.junie/guidelines.md`, so the block goes in whichever exists.
- **Copilot uses `.mcp.json`**, shared with Claude Code. VS Code calls `.vscode/mcp.json` deprecated, and Copilot CLI does not read it.
- **Gemini CLI reads only `GEMINI.md`** unless `context.fileName` in `.gemini/settings.json` names other files, or `GEMINI.md` imports `AGENTS.md`. The block goes in `AGENTS.md` in those cases. It reads `.agents/skills` too.
- **Cursor's server entry names the project folder** through `${workspaceFolder}`. Its docs do not say which folder servers start in. That is why `nest-dev-mcp mcp` takes a folder.
- **`smol-toml` was added** as a dependency of `core`, for Codex. It has no dependencies. It checks whether the server exists in any TOML spelling and that the result is valid. New text is appended, so comments and formatting survive.
- **Plugins are listed in `nest-dev-mcp.json`**, not discovered, because loading one runs its code.
- **With no agent detected, `install --yes` picks Claude Code** instead of writing files for all of them.

## Known limits

- With Claude Code and Cursor or Copilot selected, the same skill is in two folders that Cursor and Copilot both read. They may list it twice.
- If Junie uses `.junie/guidelines.md` and another selected agent creates `AGENTS.md`, Junie stops reading the old file. Move its content to `AGENTS.md`.
- Deselecting an agent leaves its files in place.
