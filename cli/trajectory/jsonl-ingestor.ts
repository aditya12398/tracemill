import { createHash } from 'node:crypto'

import { EventLine } from '../../hooks/process/event'
import type { FileStore } from '../../hooks/process/file-store'
import type { IngestOptions, Ingestor, IngestReport } from './ingestor'
import { SessionEventReader } from './session-event-reader'
import { NoIndexer, type IndexTarget, type SessionIndexer } from './session-indexer'
import { StepMapper } from './step-mapper'
import type { IngestCursor, StepRow } from './step-row'
import type { TrajectoryStore } from './trajectory-store'

const CHUNK_ROWS = 5000
const PREFIX_BYTES = 256
const NEWLINE = 0x0a
const IMPORTED = '.backfill.jsonl'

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
    private readonly indexer: SessionIndexer = new NoIndexer(),
  ) {}

  async ingestAll(onProgress?: (done: number, total: number, file: string) => void, options?: IngestOptions): Promise<IngestReport> {
    const logs = await this.logFiles()
    const report: IngestReport = { files: logs.length, skipped: 0, lines: 0, malformed: 0, steps: 0, tasks: 0 }
    const touched = new Map<string, IndexTarget>()
    let failed = 0
    let lastError: unknown = null
    for (const [index, log] of logs.entries()) {
      if (options?.shouldStop?.()) {
        report.stopped = true
        return report
      }
      const result = await this.ingestLog(log, report, touched, options?.shouldStop)
      if (!result.ok) {
        failed++
        lastError = result.error
        report.skipped++
      }
      if (report.stopped) return report
      onProgress?.(index + 1, logs.length, log.path)
    }
    if (logs.length > 0 && failed === logs.length) throw lastError
    for (const s of this.store.unindexedSessions()) {
      const target = { folder: SessionEventReader.folderOf(s.case_name), session: s.session_id }
      touched.set(`${target.folder}\n${target.session}`, target)
    }
    report.tasks = await this.indexer.index([...touched.values()])
    return report
  }

  /** a read error is returned (the file is skipped); a store error propagates */
  private async ingestLog(
    log: LogFile, report: IngestReport, touched: Map<string, IndexTarget>, shouldStop?: () => boolean,
  ): Promise<Attempt<void>> {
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
    this.touch(log.path, touched)
    const bytes = Buffer.from(text.value, 'utf8')
    if (log.gz) {
      this.commit(log.path, bytes, 0, bytes.length, { size: size.value, hash: () => '' }, report, shouldStop)
    } else {
      const imported = log.path.endsWith(IMPORTED)
      // a live log only grows, so its first bytes tell it apart; an import is written anew, so all that was read must still be there
      const hash = (upTo: number): string => createHash('sha1').update(bytes.subarray(0, imported ? upTo : PREFIX_BYTES)).digest('hex')
      const start = cur && size.value >= cur.size && cur.prefix_hash === hash(cur.offset) ? cur.offset : 0
      const end = bytes.lastIndexOf(NEWLINE) + 1
      this.commit(log.path, bytes, start, end, { size: size.value, hash }, report, shouldStop)
      if (imported && !report.stopped) await this.dropLeftOut(log.path, text.value)
    }
    return { ok: true, value: undefined }
  }

  /** an import is written whole each time: steps it no longer holds, and no other log of the session holds, leave the store */
  private async dropLeftOut(path: string, text: string): Promise<void> {
    const cut = path.lastIndexOf('/')
    const session = SessionEventReader.sessionOf(path.slice(cut + 1))
    if (session === null) return
    const gone = new Set(this.store.stepIdsOfLog(session, path.slice(path.lastIndexOf('/', cut - 1))))
    JsonlIngestor.keep(gone, text)
    if (gone.size === 0) return
    for (const name of await this.files.list(path.slice(0, cut))) {
      const other = `${path.slice(0, cut)}/${name}`
      if (other === path || SessionEventReader.sessionOf(name) !== session) continue
      const read = await attempt(() => (name.endsWith('.gz') ? this.files.readGz(other) : this.files.read(other)))
      // a log that cannot be read may hold them: drop nothing
      if (!read.ok) return
      JsonlIngestor.keep(gone, read.value ?? '')
    }
    this.store.deleteSteps([...gone])
  }

  private static keep(gone: Set<string>, text: string): void {
    for (const line of text.split('\n')) {
      const event = line === '' ? null : EventLine.parse(line)
      if (event !== null) gone.delete(event.id)
    }
  }

  /** remembers the session of a file that was read, so it gets indexed */
  private touch(path: string, touched: Map<string, IndexTarget>): void {
    const parts = path.split('/')
    const session = SessionEventReader.sessionOf(parts[parts.length - 1]!)
    if (session === null) return
    const folder = parts[parts.length - 2]!
    touched.set(`${folder}\n${session}`, { folder, session })
  }

  /** parses the complete lines in [start, end) and stores them in chunks; the cursor comes with the last chunk */
  private commit(
    path: string, bytes: Buffer, start: number, end: number,
    state: { size: number; hash: (upTo: number) => string }, report: IngestReport, shouldStop?: () => boolean,
  ): void {
    const rows: StepRow[] = []
    const rowEnds: number[] = []
    let pos = start
    while (pos < end) {
      const nl = bytes.indexOf(NEWLINE, pos)
      const stop = nl === -1 || nl >= end ? end : nl
      const line = bytes.subarray(pos, stop).toString('utf8')
      if (line.length > 0) {
        report.lines++
        const event = EventLine.parse(line)
        if (event === null) report.malformed++
        else {
          rows.push(StepMapper.fromEvent(event, path, pos))
          rowEnds.push(Math.min(stop + 1, end))
        }
      }
      pos = stop + 1
    }
    const chunks: StepRow[][] = []
    const chunkEnds: number[] = []
    for (let i = 0; i < rows.length; i += CHUNK_ROWS) {
      chunks.push(rows.slice(i, i + CHUNK_ROWS))
      chunkEnds.push(rowEnds[Math.min(i + CHUNK_ROWS, rowEnds.length) - 1]!)
    }
    if (chunks.length === 0) {
      chunks.push([])
      chunkEnds.push(end)
    }
    const cursor: IngestCursor = { file: path, size: state.size, offset: end, prefix_hash: state.hash(end) }
    let committed = 0
    for (let i = 0; i < chunks.length; i++) {
      if (shouldStop?.()) {
        if (i > 0) {
          const stoppedAt = chunkEnds[i - 1]!
          this.store.setCursor({ file: path, size: stoppedAt, offset: stoppedAt, prefix_hash: state.hash(stoppedAt) })
        }
        report.stopped = true
        report.steps += committed
        return
      }
      const chunk = chunks[i]!
      this.store.transaction(() => {
        this.store.upsertSteps(chunk)
        if (i === chunks.length - 1) this.store.setCursor(cursor)
      })
      committed += chunk.length
    }
    report.steps += committed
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
