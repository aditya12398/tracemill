import type { FileStore } from '../../hooks/process/file-store'
import type { FixStatus } from './harness-data'
import type { FixTransition } from './fix-record'
import { FixLifecycle } from './fix-lifecycle'

/** append-only JSONL of fix transitions; a fix's status is the target of its last transition */
export class FixLedger {
  constructor(private readonly files: FileStore, private readonly path: string) {}

  async move(t: Omit<FixTransition, 'v' | 'from'>): Promise<FixTransition> {
    const existing = (await this.files.read(this.path)) ?? ''
    const history = FixLedger.parse(existing).filter((x) => x.fixId === t.fixId)
    const from = history.length === 0 ? null : history[history.length - 1].to
    const reason = FixLifecycle.allowed(from, t.to, t.gate)
    if (reason !== null) throw new Error(reason)
    const transition: FixTransition = { ...t, v: 1, from }
    // a half-written last line must not swallow the new one
    const separator = existing !== '' && !existing.endsWith('\n') ? '\n' : ''
    await this.files.append(this.path, `${separator}${JSON.stringify(transition)}\n`)
    return transition
  }

  async status(fixId: string): Promise<FixStatus | null> {
    const history = await this.history(fixId)
    return history.length === 0 ? null : history[history.length - 1].to
  }

  async history(fixId: string): Promise<FixTransition[]> {
    return (await this.all()).filter((x) => x.fixId === fixId)
  }

  async all(): Promise<FixTransition[]> {
    return (await this.read()).all
  }

  /** `damaged`: a line cannot be read, so something that happened is not known */
  async read(): Promise<{ all: FixTransition[]; damaged: boolean }> {
    const text = (await this.files.read(this.path)) ?? ''
    const all = FixLedger.parse(text)
    return { all, damaged: all.length < text.split('\n').filter((l) => l.trim() !== '').length }
  }

  private static parse(text: string): FixTransition[] {
    return text.split('\n').flatMap((line): FixTransition[] => {
      if (line.trim() === '') return []
      try {
        const parsed: unknown = JSON.parse(line)
        return FixLedger.isTransition(parsed) ? [parsed] : []
      } catch {
        return []
      }
    })
  }

  private static isTransition(value: unknown): value is FixTransition {
    if (typeof value !== 'object' || value === null) return false
    const t = value as Record<string, unknown>
    return t.v === 1 && typeof t.fixId === 'string' && typeof t.at === 'number'
      && (t.from === null || typeof t.from === 'string') && typeof t.to === 'string'
      && typeof t.round === 'number' && typeof t.note === 'string'
  }
}
