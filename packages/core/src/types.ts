export interface GuidelinesTarget {
  file: string;
}

export interface McpTarget {
  file: string;
  /** `json` writes to `mcpServers`, `toml` to `[mcp_servers.<name>]`. */
  format: 'json' | 'toml';
  /**
   * What the agent expands to the project folder, such as `${workspaceFolder}`.
   * Set it when the agent does not start servers in that folder.
   */
  projectRoot?: string;
}

export interface SkillsTarget {
  dir: string;
}

export interface Agent {
  id: string;
  displayName: string;
  detect(projectRoot: string): boolean;
  supportsGuidelines?(projectRoot: string): GuidelinesTarget;
  supportsMcp?(): McpTarget;
  supportsSkills?(): SkillsTarget;
}

/** The argument a nest-dev-mcp plugin's default export is called with. */
export interface PluginApi {
  registerAgent(agent: Agent): void;
}
