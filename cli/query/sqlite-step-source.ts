import type { Database } from 'bun:sqlite'

import type { ContentReader } from './content-reader'
import type { QueryOptions, QueryRow } from './query-types'
import { MAX_EVIDENCE } from './query-types'
import { StepFilter } from './step-filter'
import type { StepSource } from './step-source'

const COMMAND_MAX = 200
const FILES_MAX = 10

interface StepRecord {
  id: string; case_name: string; session_id: string; task_id: string; ts: number; stage: string; tool: string
  cmd_head: string; cmd_sub: string; outcome: string; tokens_in: number; tokens_out: number; failure_mode_id: string
  src_file: string; src_offset: number
}

/** steps, newest first, with their files and the log line each came from */
export class SqliteStepSource implements StepSource {
  steps(db: Database, o: QueryOptions, content: ContentReader): { rows: QueryRow[]; total: number } {
    const f = StepFilter.where(o)
    const total = (db.query(`SELECT COUNT(*) AS n FROM step s WHERE 1=1${f.sql}`).get(...f.params) as { n: number }).n
    const records = db.query(
      'SELECT s.id, s.case_name, s.session_id, s.task_id, s.ts, s.stage, s.tool, s.cmd_head, s.cmd_sub, s.outcome, s.tokens_in, s.tokens_out, ' +
      `s.failure_mode_id, s.src_file, s.src_offset FROM step s WHERE 1=1${f.sql} ORDER BY s.ts DESC, s.id LIMIT ?`,
    ).all(...f.params, o.limit) as StepRecord[]
    const filesOf = db.query('SELECT path FROM step_file WHERE step_id = ? ORDER BY path LIMIT ?')
    const rows = records.map((r): QueryRow => {
      const fields: QueryRow['fields'] = {
        id: r.id,
        time: Number.isFinite(r.ts) ? new Date(r.ts).toISOString() : '',
        session: r.session_id,
        project: r.case_name,
        stage: r.stage,
        tool: r.tool,
        command: `${r.cmd_head} ${r.cmd_sub}`.trim().slice(0, COMMAND_MAX),
        outcome: r.outcome,
        tokens: r.tokens_in + r.tokens_out,
        failure_mode: r.failure_mode_id,
        files: (filesOf.all(r.id, FILES_MAX) as { path: string }[]).map((p) => p.path).join('; '),
      }
      if (content.enabled && content.promptAvailable) fields.prompt_head = content.promptHead(`${r.session_id}/${r.task_id}`)
      if (content.enabled && content.thinkingAvailable) fields.thinking = content.thinking(r.id)
      return { fields, evidence: [{ step_id: r.id, src_file: r.src_file, src_offset: r.src_offset }].slice(0, MAX_EVIDENCE), evidence_total: 1 }
    })
    return { rows, total }
  }
}
