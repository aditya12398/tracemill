import { randomBytes } from 'node:crypto'
import { appendFile, chmod, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Redactor } from '../../hooks/process/redactor'
import type { Notice, NoticeSource } from './notice'

const DIR_MODE = 0o700
const FILE_MODE = 0o600
const MAX_MESSAGE = 300
const LOG_MAX_BYTES = 1024 * 1024

const LOG_FILE = 'errors.log'
const ROTATED_LOG_FILE = 'errors.log.1'
const NOTICE_FILE = 'notice.json'

function isValidSource(v: unknown): v is NoticeSource {
  return v === 'ingest' || v === 'judge'
}

function isValidNotice(v: unknown): v is Notice {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return isValidSource(o.source) && typeof o.at === 'number' && Number.isFinite(o.at) && typeof o.message === 'string'
}

/** Records ingest and judge failures to errors.log and notice.json. Never throws. */
export class FailureReporter {
  constructor(
    private readonly dir: string,
    private readonly now: () => number,
  ) {}

  async report(source: NoticeSource, error: unknown): Promise<Notice> {
    const notice: Notice = {
      source,
      at: this.now(),
      message: FailureReporter.sanitize(error),
    }
    try {
      await mkdir(this.dir, { recursive: true, mode: DIR_MODE })
      await this.appendLog(notice)
    } catch {
      // A failing log write must never break the caller; still try notice.json.
    }
    try {
      await mkdir(this.dir, { recursive: true, mode: DIR_MODE })
      const current = await FailureReporter.read(this.dir)
      const next = [...current.filter((n) => n.source !== source), notice]
      await this.writeNoticesAtomic(next)
    } catch {
      // Swallow all reporter errors so the caller's own error output stands.
    }
    return notice
  }

  async clear(source: NoticeSource): Promise<void> {
    try {
      const current = await FailureReporter.read(this.dir)
      const next = current.filter((n) => n.source !== source)
      if (next.length === current.length) return
      await mkdir(this.dir, { recursive: true, mode: DIR_MODE })
      await this.writeNoticesAtomic(next)
    } catch {
      // Never throw.
    }
  }

  static async read(dir: string): Promise<Notice[]> {
    try {
      const raw = await readFile(join(dir, NOTICE_FILE), 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return []
      const list = (parsed as Record<string, unknown>).notices
      if (!Array.isArray(list)) return []
      return list.filter(isValidNotice)
    } catch {
      return []
    }
  }

  private async appendLog(notice: Notice): Promise<void> {
    const logPath = join(this.dir, LOG_FILE)
    const rotatedPath = join(this.dir, ROTATED_LOG_FILE)
    try {
      const st = await stat(logPath)
      if (st.size >= LOG_MAX_BYTES) {
        await rename(logPath, rotatedPath)
        await chmod(rotatedPath, FILE_MODE)
      }
    } catch {
      // Missing log file is normal on first write.
    }
    const line = `${new Date(notice.at).toISOString()} | ${notice.source} | ${notice.message}\n`
    await appendFile(logPath, line, { encoding: 'utf8', mode: FILE_MODE })
    await chmod(logPath, FILE_MODE)
  }

  private async writeNoticesAtomic(notices: Notice[]): Promise<void> {
    const target = join(this.dir, NOTICE_FILE)
    const temp = `${target}.tmp-${randomBytes(4).toString('hex')}`
    const body = JSON.stringify({ notices }, null, 2) + '\n'
    try {
      await writeFile(temp, body, { encoding: 'utf8', mode: FILE_MODE })
      await chmod(temp, FILE_MODE)
      await rename(temp, target)
    } catch (e) {
      await rm(temp, { force: true }).catch(() => undefined)
      throw e
    }
  }

  private static sanitize(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error)
    const flat = raw.replace(/[\r\n]+/g, ' ').trim()
    const redacted = Redactor.text(flat)
    return Array.from(redacted).slice(0, MAX_MESSAGE).join('')
  }
}
