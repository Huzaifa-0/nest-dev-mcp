export interface GuidelinesTarget {
  file: string;
}

export interface McpTarget {
  file: string;
  format: 'json';
}

export interface SkillsTarget {
  dir: string;
}

export interface Agent {
  id: string;
  displayName: string;
  detect(projectRoot: string): boolean;
  supportsGuidelines?(): GuidelinesTarget;
  supportsMcp?(): McpTarget;
  supportsSkills?(): SkillsTarget;
}
