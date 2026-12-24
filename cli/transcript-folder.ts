import { createReadStream } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { join, resolve } from 'node:path'

export interface AgentEntry { id: string; file: string | null; meta: string | null }
export interface SessionEntry { sessionId: string; file: string; agents: AgentEntry[] }

const HEAD_LINES = 200
const MISSING = 'ENOENT'
const AGENT_FILE = /^agent-(.+)\.jsonl$/
const AGENT_META = /^agent-(.+)\.meta\.json$/

export class TranscriptFolder {
  constructor(private readonly projectsDir: string) {}

  async sessionsFor(projectFolder: string): Promise<SessionEntry[]> {
    const root = resolve(projectFolder).replace(/\/+$/, '')
    const sessions: SessionEntry[] = []
    const seen = new Set<string>()
    for (const slug of await this.slugs()) {
      for (const name of await TranscriptFolder.names(slug).catch((): string[] => [])) {
        if (!name.endsWith('.jsonl')) continue
        const sessionId = name.slice(0, -'.jsonl'.length)
        if (seen.has(sessionId)) continue
        const file = join(slug, name)
        if (!(await TranscriptFolder.inProject(file, root))) continue
        seen.add(sessionId)
        sessions.push({ sessionId, file, agents: await this.agents(sessionId) })
      }
    }
    return sessions
  }

  private async slugs(): Promise<string[]> {
    try {
      const entries = await readdir(this.projectsDir, { withFileTypes: true })
      return entries.filter((e) => e.isDirectory()).map((e) => join(this.projectsDir, e.name))
    } catch (e) {
      return TranscriptFolder.absent(e) ? [] : Promise.reject(e)
    }
  }

  private async agents(sessionId: string): Promise<AgentEntry[]> {
    const found = new Map<string, AgentEntry>()
    for (const slug of await this.slugs()) {
      const dir = join(slug, sessionId, 'subagents')
      for (const name of await TranscriptFolder.names(dir).catch((): string[] => [])) {
        const file = AGENT_FILE.exec(name)
        const meta = AGENT_META.exec(name)
        const id = (file ?? meta)?.[1]
        if (id === undefined) continue
        const entry = found.get(id) ?? { id, file: null, meta: null }
        if (file && entry.file === null) entry.file = join(dir, name)
        if (meta && entry.meta === null) entry.meta = await TranscriptFolder.text(join(dir, name))
        found.set(id, entry)
      }
    }
    return [...found.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  }

  /** A session belongs to the project when any of its lines ran in the project folder: a project often starts in a parent folder. */
  private static async inProject(file: string, root: string): Promise<boolean> {
    const rl = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })
    try {
      for await (const line of rl) {
        if (!line.includes('"cwd"')) continue
        let cwd: unknown
        try {
          cwd = (JSON.parse(line) as { cwd?: unknown }).cwd
        } catch {
          continue
        }
        if (typeof cwd === 'string' && (cwd === root || cwd.startsWith(`${root}/`))) return true
      }
      return false
    } catch {
      // unreadable: it is left out, and must not stop the other projects
      return false
    } finally {
      rl.close()
    }
  }

  private static async head(file: string): Promise<string[]> {
    const lines: string[] = []
    const rl = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })
    try {
      for await (const line of rl) {
        lines.push(line)
        if (lines.length >= HEAD_LINES) break
      }
    } finally {
      rl.close()
    }
    return lines
  }

  private static async names(dir: string): Promise<string[]> {
    try {
      return await readdir(dir)
    } catch (e) {
      return TranscriptFolder.absent(e) ? [] : Promise.reject(e)
    }
  }

  private static async text(path: string): Promise<string | null> {
    try {
      return await readFile(path, 'utf8')
    } catch (e) {
      return TranscriptFolder.absent(e) ? null : Promise.reject(e)
    }
  }

  private static absent(e: unknown): boolean {
    return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === MISSING
  }
}
