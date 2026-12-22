import { randomUUID } from 'node:crypto'

import type { FileStore } from '../../hooks/process/file-store'
import type { Install, InstallRecord } from './install-record'

type NewInstall = Install extends infer T ? T extends Install ? Omit<T, 'v' | 'op' | 'key' | 'ts'> : never : never

/** ~/.claude/pipeline/installs.jsonl: every change Tracemill made on the user's word, append-only, so each can be taken back */
export class InstallLog {
  private readonly path: string

  constructor(private readonly files: FileStore, pipelineDir: string, private readonly now: () => number) {
    this.path = `${pipelineDir}/installs.jsonl`
  }

  /** written before the change itself, so a change is never without its line */
  async add(i: NewInstall): Promise<string> {
    const key = randomUUID()
    await this.append({ v: 1, ts: this.now(), op: 'install', key, ...i } as Install)
    return key
  }

  async undone(key: string): Promise<void> {
    await this.append({ v: 1, ts: this.now(), op: 'undo', key })
  }

  /** what is installed now, oldest first */
  async standing(): Promise<Install[]> {
    const all = InstallLog.parse(await this.files.read(this.path))
    const gone = new Set(all.flatMap((r) => (r.op === 'undo' ? [r.key] : [])))
    return all.filter((r): r is Install => r.op === 'install' && !gone.has(r.key))
  }

  /** every install there ever was, also those taken back */
  async history(): Promise<Install[]> {
    return InstallLog.parse(await this.files.read(this.path)).filter((r): r is Install => r.op === 'install')
  }

  private async append(r: InstallRecord): Promise<void> {
    const have = (await this.files.read(this.path)) ?? ''
    // a half-written last line must not swallow the new one
    await this.files.append(this.path, `${have !== '' && !have.endsWith('\n') ? '\n' : ''}${JSON.stringify(r)}\n`)
  }

  private static parse(text: string | null): InstallRecord[] {
    return (text ?? '').split('\n').flatMap((line): InstallRecord[] => {
      try {
        const r: unknown = JSON.parse(line)
        return InstallLog.valid(r) ? [r] : []
      } catch {
        return []
      }
    })
  }

  private static valid(v: unknown): v is InstallRecord {
    if (typeof v !== 'object' || v === null) return false
    const r = v as Record<string, unknown>
    const text = (...keys: string[]): boolean => keys.every((k) => typeof r[k] === 'string')
    if (r.v !== 1 || typeof r.ts !== 'number' || !text('key')) return false
    if (r.op === 'undo') return true
    if (r.op !== 'install' || !text('id', 'path')) return false
    if (r.kind === 'text') return text('added', 'bullet', 'heading', 'before')
    return r.kind === 'guards' && text('caseName', 'what', 'after') && (r.before === null || typeof r.before === 'string')
  }
}
