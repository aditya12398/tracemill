import { Redactor } from '../../hooks/process/redactor'
import type { FileStore } from '../../hooks/process/file-store'
import type { ExperimentInput, ExperimentRow, ExperimentStatus } from './experiment-row'
import type { ExperimentLog } from './experiment-log'

const STATUSES: ExperimentStatus[] = ['open', 'unmet', 'failed_capture', 'resolved']
const TEXT_CODE_POINTS = 500

export class JsonlExperimentLog implements ExperimentLog {
  constructor(private readonly files: FileStore, private readonly path: string, private readonly now: () => number) {}

  async record(input: ExperimentInput): Promise<ExperimentRow> {
    const rows = await this.rows()
    const ids = new Set(rows.map((row) => row.id))
    const row: ExperimentRow = {
      id: 'x' + this.now().toString(36) + '-' + (ids.size + 1),
      ts: this.now(),
      ...JsonlExperimentLog.clean(input),
    }
    await this.files.append(this.path, JSON.stringify(row) + '\n')
    return row
  }

  async update(id: string, patch: Partial<ExperimentInput>): Promise<ExperimentRow> {
    const current = (await this.list()).find((row) => row.id === id)
    if (current === undefined) throw new Error(`no experiment ${id}`)
    const row: ExperimentRow = { ...current, ...JsonlExperimentLog.clean({ ...current, ...patch }), ts: this.now() }
    await this.files.append(this.path, JSON.stringify(row) + '\n')
    return row
  }

  async list(): Promise<ExperimentRow[]> {
    const newest = new Map<string, ExperimentRow>()
    for (const row of await this.rows()) newest.set(row.id, row)
    return [...newest.values()]
  }

  /** redacts and cuts the text fields, then checks the rules; throws on a bad row */
  private static clean(input: Partial<ExperimentInput>): ExperimentInput {
    const text = (value: unknown): string => Array.from(Redactor.text(typeof value === 'string' ? value : '')).slice(0, TEXT_CODE_POINTS).join('')
    const row = {
      claim: text(input.claim),
      hypothesis: text(input.hypothesis),
      status: input.status as ExperimentStatus,
      failure_reason: text(input.failure_reason),
      next_approach: text(input.next_approach),
    }
    if (!STATUSES.includes(row.status)) throw new Error('bad status')
    if (row.claim.trim() === '') throw new Error('claim is empty')
    if ((row.status === 'unmet' || row.status === 'failed_capture') && (row.failure_reason.trim() === '' || row.next_approach.trim() === '')) {
      throw new Error('an unmet claim needs a failure reason and a next approach')
    }
    return row
  }

  /** every well-formed line in file order; malformed lines are skipped */
  private async rows(): Promise<ExperimentRow[]> {
    const text = (await this.files.read(this.path)) ?? ''
    const rows: ExperimentRow[] = []
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      try {
        const parsed = JSON.parse(line)
        if (parsed !== null && typeof parsed === 'object' && typeof parsed.id === 'string') rows.push(parsed as ExperimentRow)
      } catch {
        // a half-written line is skipped
      }
    }
    return rows
  }
}
