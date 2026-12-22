import type { FileStore } from '../../hooks/process/file-store'
import type { LabTask } from './lab-plan'
import { TaskFolder } from './task-folder'

/** the hash each task folder had when the lab first saw it, kept next to the plan, so a changed one is also found after a restart */
export class TaskSeals {
  private known: Record<string, string> = {}
  private saved: string | null = null

  constructor(private readonly files: FileStore, private readonly path: string) {}

  /** remembers the folders not seen before; returns those that changed since they were */
  async open(tasks: LabTask[]): Promise<string[]> {
    this.saved = await this.files.read(this.path)
    this.known = this.parse(this.saved)
    const changed = await this.changed(tasks)
    for (const dir of TaskSeals.dirs(tasks)) {
      const seal = this.known[dir] ?? await TaskSeals.seal(dir)
      if (seal !== null) this.known[dir] = seal
    }
    const text = `${JSON.stringify(this.known, null, 2)}\n`
    if (text !== this.saved) await this.files.write(this.path, text)
    this.saved = text
    return changed
  }

  /** the folders that are not as they were; one that could never be read is left to the copy, which says so */
  async changed(tasks: LabTask[]): Promise<string[]> {
    const out: string[] = []
    for (const dir of TaskSeals.dirs(tasks)) {
      if (this.known[dir] !== undefined && (await TaskSeals.seal(dir)) !== this.known[dir]) out.push(dir)
    }
    return out
  }

  /** false when someone else wrote to the file since it was opened */
  async untouched(): Promise<boolean> {
    return (await this.files.read(this.path)) === this.saved
  }

  private static dirs(tasks: LabTask[]): string[] {
    return [...new Set(tasks.map((t) => t.dir))]
  }

  private static async seal(dir: string): Promise<string | null> {
    return TaskFolder.seal(dir).catch(() => null)
  }

  private parse(text: string | null): Record<string, string> {
    if (text === null) return {}
    let v: unknown = null
    try {
      v = JSON.parse(text)
    } catch {
      // said below
    }
    if (typeof v !== 'object' || v === null || Object.values(v).some((x) => typeof x !== 'string')) throw new Error(`${this.path} is damaged. Put it back from a copy, or give the plan a new name.`)
    return v as Record<string, string>
  }
}
