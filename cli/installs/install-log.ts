import { randomUUID } from 'node:crypto'

import type { FileStore } from '../../hooks/process/file-store'
import { InstallHistory } from './install-history'
import { MARKS, type Install, type InstallRecord, type Mark } from './install-record'

type NewInstall = Install extends infer T ? T extends Install ? Omit<T, 'v' | 'op' | 'key' | 'ts'> : never : never

/** ~/.claude/pipeline/installs.jsonl: every change Tracemill made on the user's word, append-only, so each can be taken back */
export class InstallLog {
  private readonly path: string

  constructor(private readonly files: FileStore, pipelineDir: string, private readonly now: () => number) {
    this.path = `${pipelineDir}/installs.jsonl`
  }

  /** the line goes in before the change and `done` after it, so a change cut off half way is known */
  async around(i: NewInstall, change: () => Promise<void>): Promise<void> {
    const key = randomUUID()
    await this.append({ v: 1, ts: this.now(), op: 'install', key, ...i } as Install)
    await change()
    await this.mark(key, 'done')
  }

  async mark(key: string, op: Mark, to?: string): Promise<void> {
    await this.append({ v: 1, ts: this.now(), op, key, ...(to === undefined ? {} : { to }) })
  }

  async read(): Promise<InstallHistory> {
    const lines = ((await this.files.read(this.path)) ?? '').split('\n')
    const records: InstallRecord[] = []
    let damaged: number | null = null
    for (const [n, line] of lines.entries()) {
      if (line.trim() === '') continue
      const r = InstallLog.parse(line)
      if (r === null) damaged ??= n + 1
      else records.push(r)
    }
    return new InstallHistory(records, damaged === null ? null : `${this.path} is damaged at line ${damaged}`)
  }

  private async append(r: InstallRecord): Promise<void> {
    const have = (await this.files.read(this.path)) ?? ''
    // a half-written last line must not swallow the new one
    await this.files.append(this.path, `${have !== '' && !have.endsWith('\n') ? '\n' : ''}${JSON.stringify(r)}\n`)
  }

  private static parse(line: string): InstallRecord | null {
    try {
      const r: unknown = JSON.parse(line)
      return InstallLog.valid(r) ? r : null
    } catch {
      return null
    }
  }

  private static valid(v: unknown): v is InstallRecord {
    if (typeof v !== 'object' || v === null) return false
    const r = v as Record<string, unknown>
    const text = (...keys: string[]): boolean => keys.every((k) => typeof r[k] === 'string')
    if (r.v !== 1 || typeof r.ts !== 'number' || !text('key')) return false
    if (MARKS.some((m) => m === r.op)) return true
    if (r.op !== 'install' || !text('id', 'path')) return false
    if (r.kind === 'text') return text('added', 'bullet', 'heading', 'before') && typeof r.twin === 'boolean'
    return r.kind === 'guards' && text('caseName', 'what', 'after') && (r.before === null || typeof r.before === 'string')
  }
}
