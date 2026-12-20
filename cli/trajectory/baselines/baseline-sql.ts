import type { Database } from 'bun:sqlite'

import type { BaselineStore, FileStepTime } from './baseline-store'
import type {
  BaselineMeasure, BaselineSet, EvidenceLink, FileBaseline, FileEvidence, FirstStep, TaskBaseline, TypeBaseline,
} from './baseline-types'

const CHUNK = 500
const TABLES = ['baseline_task', 'baseline_evidence', 'baseline_first_step', 'baseline_type', 'baseline_file', 'baseline_file_evidence', 'baseline_meta']

const TASK_COLUMNS = [
  'task_id', 'session_id', 'case_name', 'type_tag', 'mode', 'outcome', 'finished', 'corrections', 'loops', 'rework', 'mistakes',
  'correction_conf', 'loop_conf', 'rework_conf', 'first5_count', 'wall_ms', 'active_ms', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'failure_modes',
]
const EVIDENCE_COLUMNS = ['task_id', 'measure', 'pos', 'step_id', 'src_file', 'src_offset']
const FIRST_COLUMNS = ['task_id', 'pos', 'step_id', 'activity_group', 'activity_step', 'tool', 'outcome', 'files', 'src_file', 'src_offset']
const TYPE_COLUMNS = ['type_tag', 'tasks', 'finished_tasks', 'wall_ms_total', 'wall_ms_median', 'active_ms_total', 'active_ms_median', 'tokens_total', 'tokens_median']
const FILE_COLUMNS = ['case_name', 'path', 'touches', 'agent_ms', 'subagent_ms', 'union_ms']
const FILE_EVIDENCE_COLUMNS = ['case_name', 'path', 'pos', 'step_id', 'src_file', 'src_offset', 'duration_ms']

type Param = string | number

/** the SQL of every BaselineStore method; every value is a bound parameter */
export class BaselineSql implements BaselineStore {
  constructor(private readonly db: Database) {}

  replaceBaselines(set: BaselineSet): void {
    this.db.transaction(() => {
      for (const t of TABLES) this.db.run(`DELETE FROM ${t}`)
      this.insert('baseline_task', TASK_COLUMNS, set.tasks.map((t) => ({ ...t, finished: t.finished ? 1 : 0 })))
      this.insert('baseline_evidence', EVIDENCE_COLUMNS, set.evidence)
      this.insert('baseline_first_step', FIRST_COLUMNS, set.firstSteps)
      this.insert('baseline_type', TYPE_COLUMNS, set.types)
      this.insert('baseline_file', FILE_COLUMNS, set.files)
      this.insert('baseline_file_evidence', FILE_EVIDENCE_COLUMNS, set.fileEvidence)
      const meta = this.db.prepare('INSERT INTO baseline_meta (key, value) VALUES (?, ?)')
      meta.run('computed_at', String(set.computedAt))
      meta.run('tasks', String(set.tasks.length))
    })()
  }

  indexedSessions(): { case_name: string; session_id: string }[] {
    return this.db.query('SELECT id AS session_id, case_name FROM session ORDER BY id').all() as { case_name: string; session_id: string }[]
  }

  stepRefs(ids: string[]): Map<string, { src_file: string; src_offset: number }> {
    const out = new Map<string, { src_file: string; src_offset: number }>()
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK)
      const rows = this.db
        .query(`SELECT id, src_file, src_offset FROM step WHERE id IN (${chunk.map(() => '?').join(', ')})`)
        .all(...chunk) as { id: string; src_file: string; src_offset: number }[]
      for (const r of rows) out.set(r.id, { src_file: r.src_file, src_offset: r.src_offset })
    }
    return out
  }

  failureModeCounts(): { session_id: string; task_id: string; failure_mode_id: string; n: number }[] {
    return this.db
      .query("SELECT session_id, task_id, failure_mode_id, COUNT(*) AS n FROM step WHERE failure_mode_id <> '' GROUP BY session_id, task_id, failure_mode_id")
      .all() as { session_id: string; task_id: string; failure_mode_id: string; n: number }[]
  }

  forEachFileStep(visit: (row: FileStepTime) => void): void {
    const query = this.db.query(
      'SELECT s.case_name AS case_name, f.path AS path, s.id AS step_id, s.ts AS ts, s.duration_ms AS duration_ms, s.actor_kind AS actor_kind, s.src_file AS src_file, s.src_offset AS src_offset ' +
      'FROM step_file f JOIN step s ON s.id = f.step_id ORDER BY s.case_name, f.path, s.ts, s.id',
    )
    for (const row of query.iterate()) visit(row as FileStepTime)
  }

  baselineTasks(filter: { typeTag?: string; mode?: string } = {}): TaskBaseline[] {
    const parts: string[] = []
    const params: Param[] = []
    if (filter.typeTag !== undefined) { parts.push('type_tag = ?'); params.push(filter.typeTag) }
    if (filter.mode !== undefined) { parts.push('mode = ?'); params.push(filter.mode) }
    const where = parts.length === 0 ? '' : ` WHERE ${parts.join(' AND ')}`
    const rows = this.db.query(`SELECT ${TASK_COLUMNS.join(', ')} FROM baseline_task${where} ORDER BY task_id`).all(...params)
    return (rows as Record<string, unknown>[]).map((r) => ({ ...r, finished: r.finished === 1 }) as unknown as TaskBaseline)
  }

  baselineEvidence(taskId: string, measure?: BaselineMeasure): EvidenceLink[] {
    const base = `SELECT ${EVIDENCE_COLUMNS.join(', ')} FROM baseline_evidence WHERE task_id = ?`
    return (measure === undefined
      ? this.db.query(`${base} ORDER BY measure, pos`).all(taskId)
      : this.db.query(`${base} AND measure = ? ORDER BY pos`).all(taskId, measure)) as EvidenceLink[]
  }

  baselineFirstSteps(taskId: string): FirstStep[] {
    return this.db.query(`SELECT ${FIRST_COLUMNS.join(', ')} FROM baseline_first_step WHERE task_id = ? ORDER BY pos`).all(taskId) as FirstStep[]
  }

  baselineTypes(): TypeBaseline[] {
    return this.db.query(`SELECT ${TYPE_COLUMNS.join(', ')} FROM baseline_type ORDER BY type_tag`).all() as TypeBaseline[]
  }

  baselineFiles(filter: { caseName?: string; limit?: number } = {}): FileBaseline[] {
    const where = filter.caseName === undefined ? '' : ' WHERE case_name = ?'
    const params: Param[] = filter.caseName === undefined ? [] : [filter.caseName]
    const limit = filter.limit === undefined ? '' : ' LIMIT ?'
    if (filter.limit !== undefined) params.push(filter.limit)
    return this.db
      .query(`SELECT ${FILE_COLUMNS.join(', ')} FROM baseline_file${where} ORDER BY agent_ms DESC, path${limit}`)
      .all(...params) as FileBaseline[]
  }

  baselineFileEvidence(caseName: string, path: string): FileEvidence[] {
    return this.db
      .query(`SELECT ${FILE_EVIDENCE_COLUMNS.join(', ')} FROM baseline_file_evidence WHERE case_name = ? AND path = ? ORDER BY duration_ms DESC, pos`)
      .all(caseName, path) as FileEvidence[]
  }

  private insert(table: string, columns: string[], rows: object[]): void {
    if (rows.length === 0) return
    const put = this.db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`)
    for (const row of rows) put.run(...columns.map((c) => (row as Record<string, Param>)[c]!))
  }
}
