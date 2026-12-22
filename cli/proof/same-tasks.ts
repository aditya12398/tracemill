import type { LabTask } from '../lab/lab-plan'
import { TaskFolder } from '../lab/task-folder'

/** tasks that are one task under two names: the same files to start from, and the same request or the same check. Counted twice, one lucky task could prove anything */
export class SameTasks {
  /** the first pair found, or null */
  static async find(tasks: LabTask[]): Promise<[string, string] | null> {
    const seen = new Map<string, string>()
    for (const t of tasks) {
      const start = await TaskFolder.seal(t.dir).catch(() => t.dir)
      const keys = [['request', t.prompt.trim()], ['check', ...t.check]].map((k) => JSON.stringify([start, k]))
      const first = keys.map((k) => seen.get(k)).find((x) => x !== undefined)
      if (first !== undefined) return [first, t.id]
      for (const k of keys) seen.set(k, t.id)
    }
    return null
  }
}
