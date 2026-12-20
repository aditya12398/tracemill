import { SessionNames } from '../session-names'
import type { SessionLabels } from './session-labels'

/** titles and branches read from Claude Code's transcripts; any error gives no labels */
export class ProjectSessionLabels implements SessionLabels {
  private readonly names: SessionNames

  constructor(projectsDir: string) {
    this.names = new SessionNames(projectsDir)
  }

  async titles(ids: string[]): Promise<Record<string, string>> {
    try { return await this.names.read(ids) } catch { return {} }
  }

  async branches(ids: string[]): Promise<Record<string, string>> {
    try { return await this.names.branches(ids) } catch { return {} }
  }
}
