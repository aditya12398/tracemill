import { createReadStream } from 'node:fs'
import { existsSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'

export interface FoundProject { folder: string; ids: string[]; sessions: number; lastUsed: number }

const MISSING = 'ENOENT'
const SESSION_FILE = /\.jsonl$/

/** The projects found in the transcript folder: one per git repository, or folder, that sessions started in, newest first. */
export class ProjectFinder {
  /** transcripts the last find could not read, or found no record in */
  skipped = 0

  constructor(private readonly projectsDir: string, private readonly home: string = homedir(), private readonly temps: string[] = []) {}

  async find(since: number): Promise<FoundProject[]> {
    const byFolder = new Map<string, FoundProject>()
    this.skipped = 0
    for (const slug of await ProjectFinder.slugs(this.projectsDir)) {
      for (const file of await ProjectFinder.sessionFiles(slug)) {
        const start = await ProjectFinder.startFolder(file)
        if (start === undefined) this.skipped += 1
        if (start === undefined || start === null || this.temps.some((temp) => ProjectFinder.within(start, temp))) continue
        const folder = this.root(start)
        if (folder === this.home || folder === '/') continue
        const lastUsed = (await stat(file)).mtimeMs
        const entry = byFolder.get(folder) ?? { folder, ids: [], sessions: 0, lastUsed: 0 }
        const id = basename(file, '.jsonl')
        if (!entry.ids.includes(id)) entry.ids.push(id)
        entry.sessions = entry.ids.length
        entry.lastUsed = Math.max(entry.lastUsed, lastUsed)
        byFolder.set(folder, entry)
      }
    }
    return [...byFolder.values()]
      .filter((p) => p.lastUsed >= since)
      .sort((a, b) => b.lastUsed - a.lastUsed || (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0))
  }

  /** the git repository holding the folder, short of the home directory; else the folder itself */
  private root(start: string): string {
    for (let dir = start; dir !== this.home && dir !== dirname(dir); dir = dirname(dir)) {
      if (existsSync(join(dir, '.git'))) return dir
    }
    return start
  }

  private static within(folder: string, parent: string): boolean {
    return folder === parent || folder.startsWith(`${parent}/`)
  }

  private static async slugs(projectsDir: string): Promise<string[]> {
    try {
      const entries = await readdir(projectsDir, { withFileTypes: true })
      return entries.filter((e) => e.isDirectory()).map((e) => join(projectsDir, e.name))
    } catch (e) {
      return ProjectFinder.absent(e) ? [] : Promise.reject(e)
    }
  }

  /** top-level session files only; the subagent folders beside them are not sessions */
  private static async sessionFiles(slug: string): Promise<string[]> {
    try {
      const entries = await readdir(slug, { withFileTypes: true })
      return entries.filter((e) => e.isFile() && SESSION_FILE.test(e.name)).map((e) => join(slug, e.name))
    } catch {
      return []
    }
  }

  /** The first cwd in the file, when it is an absolute path; null when there is none; undefined when the file is damaged or cannot be read. */
  private static async startFolder(file: string): Promise<string | null | undefined> {
    let rl: ReturnType<typeof createInterface> | null = null
    try {
      rl = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })
      let record = false
      let text = false
      for await (const line of rl) {
        text ||= line.trim() !== ''
        record ||= ProjectFinder.parses(line)
        if (!line.includes('"cwd"')) continue
        let cwd: unknown
        try {
          cwd = (JSON.parse(line) as { cwd?: unknown }).cwd
        } catch {
          continue
        }
        if (typeof cwd !== 'string') continue
        if (!isAbsolute(cwd)) return null
        return cwd.replace(/\/+$/, '') || '/'
      }
      return text && !record ? undefined : null
    } catch {
      return undefined
    } finally {
      rl?.close()
    }
  }

  private static parses(line: string): boolean {
    try {
      JSON.parse(line)
      return true
    } catch {
      return false
    }
  }

  private static absent(e: unknown): boolean {
    return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === MISSING
  }
}
