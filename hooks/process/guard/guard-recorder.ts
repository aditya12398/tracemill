import type { FileStore } from '../file-store'
import { GuardFile, type LiveGuard } from './guard-file'
import type { GuardFire } from './live-guards'

/** adds a line per fired rule to the session's own file: names and outcomes only, never a path or a command */
export class GuardRecorder {
  constructor(private readonly files: FileStore & { flush?(): Promise<void> }, private readonly pipelineDir: string, private readonly caseName: string, private readonly session: string) {}

  async add(ts: number, tool: string, fired: LiveGuard[], ok: boolean | null): Promise<void> {
    if (fired.length === 0) return
    const lines = fired.map((g) => JSON.stringify({ v: 1, ts, rule: g.rule.id, mode: g.mode, action: g.rule.action, tool, ok } satisfies GuardFire))
    await this.files.append(`${GuardFile.firesDir(this.pipelineDir, this.caseName)}/${this.session.replace(/[^A-Za-z0-9._-]/g, '_')}.jsonl`, `${lines.join('\n')}\n`)
    await this.files.flush?.()
  }
}
