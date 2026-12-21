import { spawnSync } from 'node:child_process'
import { ClaudeFinder } from '../../bin/claude-finder.mjs'

export interface BinaryFinder {
  find(): { path: string } | null
}

/** Where Claude Code is: CLAUDE_BIN, PATH, or an editor extension (VS Code users have no `claude` on PATH). */
export class ClaudeBinary {
  constructor(private readonly finder: BinaryFinder = new ClaudeFinder(spawnSync)) {}

  path(): string {
    return this.finder.find()?.path ?? 'claude'
  }
}
