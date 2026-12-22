import type { FileStore } from '../file-store'
import { GuardFile } from './guard-file'

export interface LiveCount { fired: number; failed: number; worked: number }

/** what the live rules of one project did so far, read from every session's record */
export class GuardFireLog {
  constructor(private readonly files: FileStore, private readonly pipelineDir: string) {}

  async counts(caseName: string): Promise<Map<string, LiveCount>> {
    const dir = GuardFile.firesDir(this.pipelineDir, caseName)
    const out = new Map<string, LiveCount>()
    for (const name of (await this.files.list(dir)).filter((n) => n.endsWith('.jsonl'))) {
      for (const line of ((await this.files.read(`${dir}/${name}`)) ?? '').split('\n')) {
        const fire = GuardFireLog.parse(line)
        if (fire === null) continue
        const c = out.get(fire.rule) ?? { fired: 0, failed: 0, worked: 0 }
        c.fired += 1
        if (fire.ok === false) c.failed += 1
        if (fire.ok === true) c.worked += 1
        out.set(fire.rule, c)
      }
    }
    return out
  }

  private static parse(line: string): { rule: string; ok: unknown } | null {
    try {
      const v = JSON.parse(line) as { v?: unknown; rule?: unknown; ok?: unknown } | null
      return v !== null && v.v === 1 && typeof v.rule === 'string' ? { rule: v.rule, ok: v.ok } : null
    } catch {
      return null
    }
  }
}
