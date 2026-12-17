import { createReadStream } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { Redactor } from '../hooks/process/redactor'

/** The title Claude Code shows for a session, read from its transcript; a renamed session keeps the user's name. */
export class SessionNames {
  constructor(private readonly projectsDir: string) {}

  read(sessionIds: string[]): Promise<Record<string, string>> {
    return this.each(sessionIds, SessionNames.title)
  }

  /** The git branch each session was last on; a detached head is not one. */
  branches(sessionIds: string[]): Promise<Record<string, string>> {
    return this.each(sessionIds, SessionNames.branch)
  }

  private async each(sessionIds: string[], of: (file: string) => Promise<string>): Promise<Record<string, string>> {
    const names: Record<string, string> = {}
    const wanted = new Set(sessionIds.map((id) => `${id}.jsonl`))
    for (const folder of await SessionNames.list(this.projectsDir)) {
      for (const file of await SessionNames.list(join(this.projectsDir, folder))) {
        if (!wanted.has(file)) continue
        const name = await of(join(this.projectsDir, folder, file))
        if (name !== '') names[file.slice(0, -'.jsonl'.length)] = Redactor.text(name)
      }
    }
    return names
  }

  private static async list(dir: string): Promise<string[]> {
    try {
      return await readdir(dir)
    } catch {
      return []
    }
  }

  private static async branch(file: string): Promise<string> {
    let last = ''
    for await (const line of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
      if (!line.includes('"gitBranch"')) continue
      try {
        const { gitBranch } = JSON.parse(line) as { gitBranch?: unknown }
        if (typeof gitBranch === 'string' && gitBranch && gitBranch !== 'HEAD') last = gitBranch
      } catch {
        // a half-written line carries no branch
      }
    }
    return last
  }

  private static async title(file: string): Promise<string> {
    let custom = ''
    let generated = ''
    for await (const line of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
      if (!line.includes('-title"')) continue
      try {
        const record = JSON.parse(line) as { type?: unknown; customTitle?: unknown; aiTitle?: unknown }
        if (record.type === 'custom-title' && typeof record.customTitle === 'string') custom = record.customTitle
        if (record.type === 'ai-title' && typeof record.aiTitle === 'string') generated = record.aiTitle
      } catch {
        // a half-written line carries no title
      }
    }
    return custom || generated
  }
}
