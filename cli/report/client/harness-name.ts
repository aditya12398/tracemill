const NAMES: Record<string, string> = {
  'claude-code': 'Claude Code',
  agy: "Google's agy (Antigravity)",
  antigravity: "Google's agy (Antigravity)",
  codex: 'Codex',
  copilot: 'GitHub Copilot',
  'gemini-cli': 'Gemini CLI',
  opencode: 'OpenCode',
}

/** The name a person reads for a recorded harness id: claude-code is Claude Code. Ids it does not know are kept. */
export class HarnessName {
  static of(id: string): string {
    return NAMES[id] ?? id
  }
}
