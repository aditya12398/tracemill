import { EventLine } from '../../hooks/process/event'
import type { FileStore } from '../../hooks/process/file-store'
import { SignalColumns } from './signal-columns'
import { StepMapper } from './step-mapper'
import type { StepRow } from './step-row'
import type { TrajectoryStore } from './trajectory-store'

const RAW_MAX = 300
const NEWLINE = 0x0a
/** fields not compared: set later (failure_mode_id), compared apart (files, signals) */
const SKIPPED = new Set(['failure_mode_id', 'files', 'signals'])

export interface SampleMismatch { field: string; stored: string; source: string }
export interface SampleResult { step_id: string; src_file: string; src_offset: number; raw: string; found: boolean; mismatches: SampleMismatch[] }

/** draws stored steps and checks each against the log line it came from */
export class SourceSampler {
  constructor(
    private readonly files: FileStore,
    private readonly store: TrajectoryStore,
  ) {}

  async check(count: number, seed: number): Promise<SampleResult[]> {
    const results: SampleResult[] = []
    for (const row of this.store.sampleSteps(count, seed)) results.push(await this.checkRow(row))
    return results
  }

  private async checkRow(row: StepRow): Promise<SampleResult> {
    const result: SampleResult = { step_id: row.id, src_file: row.src_file, src_offset: row.src_offset, raw: '', found: false, mismatches: [] }
    let line: string | null = null
    try {
      line = await this.lineOf(row)
    } catch {
      line = null
    }
    if (line === null) return result
    result.raw = Array.from(line).slice(0, RAW_MAX).join('')
    const parsed = EventLine.parse(line)
    if (parsed === null || parsed.id !== row.id) return result
    result.found = true
    result.mismatches = SourceSampler.compare(row, StepMapper.fromEvent(parsed, row.src_file, row.src_offset))
    return result
  }

  private async lineOf(row: StepRow): Promise<string | null> {
    let text: string | null
    if (row.src_file.endsWith('.jsonl.gz')) {
      const all = await this.files.readGz(row.src_file)
      text = all === null ? null : Buffer.from(all, 'utf8').subarray(row.src_offset).toString('utf8')
    } else {
      text = await this.files.readFrom(row.src_file, row.src_offset)
    }
    if (text === null || text === '') return null
    const end = text.indexOf('\n')
    return end === -1 ? text : text.slice(0, end)
  }

  /** a field matches when equal, or when the source value is empty, 0 or an unknown outcome (the stored value came from the other copy) */
  private static compare(stored: StepRow, source: StepRow): SampleMismatch[] {
    const out: SampleMismatch[] = []
    const check = (field: string, a: unknown, b: unknown): void => {
      if (a === b || b === '' || b === 0 || (field === 'outcome' && b === 'unknown')) return
      out.push({ field, stored: String(a), source: String(b) })
    }
    for (const key of Object.keys(source) as (keyof StepRow)[]) {
      if (!SKIPPED.has(key)) check(key, stored[key], source[key])
    }
    const have = new Set(stored.files)
    for (const path of source.files) if (!have.has(path)) out.push({ field: 'files', stored: stored.files.join(','), source: path })
    const a = (stored.signals ?? SignalColumns.defaults()) as unknown as Record<string, unknown>
    const b = (source.signals ?? SignalColumns.defaults()) as unknown as Record<string, unknown>
    for (const name of SignalColumns.NAMES) check(name, a[name], b[name])
    return out
  }
}
