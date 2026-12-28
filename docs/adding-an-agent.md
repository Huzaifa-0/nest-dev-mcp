# Adding an agent

A plugin is a module whose default export receives `registerAgent`:

```js
// boost-agent.mjs
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export default ({ registerAgent }) => {
  registerAgent({
    id: 'my-agent',
    displayName: 'My Agent',
    detect: (projectRoot) => existsSync(join(projectRoot, '.my-agent')),
    supportsGuidelines: () => ({ file: 'AGENTS.md' }),
    supportsSkills: () => ({ dir: '.agents/skills' }),
    supportsMcp: () => ({ file: '.my-agent/mcp.json', format: 'json' }),
  });
};
```

List it in `nest-boost.json`, then run `nest-boost install` to choose the agent:

```json
{
  "agents": [],
  "plugins": ["./boost-agent.mjs"]
}
```

A plugin can be a path relative to the project or an installed package. Only plugins you list are run.

## The agent object

| Field                | Meaning                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------- |
| `id`                 | Unique. Used in the `agents` list                                                       |
| `displayName`        | Shown in the install prompt                                                             |
| `detect`             | Returns whether the project already uses this agent, to preselect it on a first install |
| `supportsGuidelines` | The Markdown file the agent always reads. Receives the project folder                   |
| `supportsSkills`     | The folder the agent reads skills from                                                  |
| `supportsMcp`        | The project's MCP configuration file                                                    |

Leave out what the agent does not support. Paths are relative to the project. Agents may share files: each is written once.

`supportsMcp` also takes:

- `format`: `json` adds the server under `mcpServers`, `toml` adds a `[mcp_servers.nest-boost]` table.
- `projectRoot`: what the agent expands to the project folder, such as `${workspaceFolder}`. Set it if the agent does not start servers in that folder.

## Publishing one

For TypeScript, import the types from `@nest-boost/agents`:

```ts
import type { PluginApi } from '@nest-boost/agents';

export default ({ registerAgent }: PluginApi) => {
  // ...
};
```

Use the `registerAgent` you are given, because importing it may load a second copy of the package. If your `package.json` has `exports`, include a `default` condition.
