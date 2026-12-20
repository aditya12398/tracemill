import { createHash } from 'node:crypto'

import { EventLine } from '../../hooks/process/event'
import type { FileStore } from '../../hooks/process/file-store'
import type { Ingestor, IngestReport } from './ingestor'
import { StepMapper } from './step-mapper'
import type { IngestCursor, StepRow } from './step-row'
import type { TrajectoryStore } from './trajectory-store'

const CHUNK_ROWS = 5000
const PREFIX_BYTES = 256
const NEWLINE = 0x0a

interface LogFile { path: string; gz: boolean }
type Attempt<T> = { ok: true; value: T } | { ok: false; error: unknown }

async function attempt<T>(work: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    return { ok: false, error }
  }
}

/** keeps the trajectory store in step with the event logs under eventsRoot, reading only new lines */
export class JsonlIngestor implements Ingestor {
  constructor(
    private readonly files: FileStore,
    private readonly store: TrajectoryStore,
    private readonly eventsRoot: string,
  ) {}

  async ingestAll(onProgress?: (done: number, total: number, file: string) => void): Promise<IngestReport> {
    const logs = await this.logFiles()
    const report: IngestReport = { files: logs.length, skipped: 0, lines: 0, malformed: 0, steps: 0 }
    let failed = 0
    let lastError: unknown = null
    for (const [index, log] of logs.entries()) {
      const result = await this.ingestLog(log, report)
      if (!result.ok) {
        failed++
        lastError = result.error
        report.skipped++
      }
      onProgress?.(index + 1, logs.length, log.path)
    }
    if (logs.length > 0 && failed === logs.length) throw lastError
    return report
  }

  /** a read error is returned (the file is skipped); a store error propagates */
  private async ingestLog(log: LogFile, report: IngestReport): Promise<Attempt<void>> {
    const size = await attempt(() => this.files.size(log.path))
    if (!size.ok) return size
    const cur = this.store.cursor(log.path)
    if (cur && cur.size === size.value) {
      report.skipped++
      return { ok: true, value: undefined }
    }
    const text = await attempt(() => (log.gz ? this.files.readGz(log.path) : this.files.read(log.path)))
    if (!text.ok) return text
    if (text.value === null) return { ok: true, value: undefined }
    const bytes = Buffer.from(text.value, 'utf8')
    if (log.gz) {
      this.commit(log.path, bytes, 0, bytes.length, { size: size.value, prefix_hash: '' }, report)
    } else {
      const prefix = createHash('sha1').update(bytes.subarray(0, PREFIX_BYTES)).digest('hex')
      const start = cur && cur.prefix_hash === prefix && size.value >= cur.size ? cur.offset : 0
      const end = bytes.lastIndexOf(NEWLINE) + 1
      this.commit(log.path, bytes, start, end, { size: size.value, prefix_hash: prefix }, report)
    }
    return { ok: true, value: undefined }
  }

  /** parses the complete lines in [start, end) and stores them in chunks; the cursor comes with the last chunk */
  private commit(
    path: string, bytes: Buffer, start: number, end: number,
    state: { size: number; prefix_hash: string }, report: IngestReport,
  ): void {
    const rows: StepRow[] = []
    let pos = start
    while (pos < end) {
      const nl = bytes.indexOf(NEWLINE, pos)
      const stop = nl === -1 || nl >= end ? end : nl
      const line = bytes.subarray(pos, stop).toString('utf8')
      if (line.length > 0) {
        report.lines++
        const event = EventLine.parse(line)
        if (event === null) report.malformed++
        else rows.push(StepMapper.fromEvent(event, path, pos))
      }
      pos = stop + 1
    }
    const chunks: StepRow[][] = []
    for (let i = 0; i < rows.length; i += CHUNK_ROWS) chunks.push(rows.slice(i, i + CHUNK_ROWS))
    if (chunks.length === 0) chunks.push([])
    const cursor: IngestCursor = { file: path, size: state.size, offset: end, prefix_hash: state.prefix_hash }
    chunks.forEach((chunk, i) => {
      this.store.transaction(() => {
        this.store.upsertSteps(chunk)
        if (i === chunks.length - 1) this.store.setCursor(cursor)
      })
    })
    report.steps += rows.length
  }

  /** case folders, then their .jsonl, .backfill.jsonl and .jsonl.gz files, each sorted by name */
  private async logFiles(): Promise<LogFile[]> {
    const logs: LogFile[] = []
    for (const folder of (await this.files.list(this.eventsRoot)).sort()) {
      const dir = `${this.eventsRoot}/${folder}`
      for (const name of (await this.files.list(dir)).sort()) {
        if (name.endsWith('.jsonl.gz')) logs.push({ path: `${dir}/${name}`, gz: true })
        else if (name.endsWith('.jsonl')) logs.push({ path: `${dir}/${name}`, gz: false })
      }
    }
    return logs
  }
}
