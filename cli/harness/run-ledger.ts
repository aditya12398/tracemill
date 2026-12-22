import type { FileStore } from '../../hooks/process/file-store'
import type { RunRecord, TaskSet } from './run-record'

const SETS: TaskSet[] = ['learn', 'check', 'sealed']

/** append-only JSONL of run records; a damaged line is skipped and counted, and the first run with an id wins */
export class RunLedger {
  constructor(private readonly files: FileStore, private readonly path: string) {}

  async append(r: RunRecord): Promise<void> {
    if (!RunLedger.valid(r)) throw new Error('invalid run record')
    const existing = (await this.files.read(this.path)) ?? ''
    // a half-written last line must not swallow the new one
    const separator = existing !== '' && !existing.endsWith('\n') ? '\n' : ''
    await this.files.append(this.path, `${separator}${JSON.stringify(r)}\n`)
  }

  async read(): Promise<{ runs: RunRecord[]; skipped: number }> {
    const text = (await this.files.read(this.path)) ?? ''
    const seen = new Set<string>()
    const runs: RunRecord[] = []
    let skipped = 0
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        skipped++
        continue
      }
      if (!RunLedger.valid(parsed)) {
        skipped++
        continue
      }
      if (seen.has(parsed.id)) continue
      seen.add(parsed.id)
      runs.push(parsed)
    }
    return { runs, skipped }
  }

  private static valid(value: unknown): value is RunRecord {
    if (typeof value !== 'object' || value === null) return false
    const r = value as Record<string, unknown>
    const numbers = [r.at, r.repeat, r.durationMs, r.codeSteps, r.modelSteps]
    return r.v === 1 && RunLedger.text(r.id) && RunLedger.text(r.harnessId) && RunLedger.text(r.taskId)
      && typeof r.model === 'string' && SETS.includes(r.set as TaskSet)
      && (r.passed === true || r.passed === false || r.passed === null)
      && Array.isArray(r.mistakes) && r.mistakes.every((m) => typeof m === 'string')
      && (r.tokens === null || RunLedger.count(r.tokens)) && numbers.every(RunLedger.count)
  }

  private static count(n: unknown): boolean {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0
  }

  private static text(value: unknown): boolean {
    return typeof value === 'string' && value.trim() !== ''
  }
}
