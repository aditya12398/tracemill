import type { Database } from 'bun:sqlite'

import { FailureModeTaxonomy } from '../failure-modes/failure-mode-taxonomy'
import type { FailureSource } from './failure-source'
import type { QueryOptions, QueryRow } from './query-types'
import { MAX_EVIDENCE } from './query-types'
import { StepFilter } from './step-filter'

/** failure modes with their step counts; names from the failure_mode table when there is one, else the taxonomy, else the id */
export class SqliteFailureSource implements FailureSource {
  failures(db: Database, o: QueryOptions): { rows: QueryRow[]; total: number } {
    const f = StepFilter.where(o)
    const base = `FROM step s WHERE s.failure_mode_id <> ''${f.sql}`
    const total = (db.query(`SELECT COUNT(DISTINCT s.failure_mode_id) AS n ${base}`).get(...f.params) as { n: number }).n
    const hasTable = db.query("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'failure_mode'").get() !== null
    const names = hasTable ? SqliteFailureSource.tableNames(db) : new Map<string, string>()
    const groups = db.query(
      `SELECT s.failure_mode_id AS mode, COUNT(*) AS steps, COUNT(DISTINCT s.session_id) AS sessions, MAX(s.ts) AS last_ts ${base} ` +
      'GROUP BY s.failure_mode_id ORDER BY steps DESC, mode LIMIT ?',
    ).all(...f.params, o.limit) as { mode: string; steps: number; sessions: number; last_ts: number }[]
    const newest = db.query(
      `SELECT s.id AS step_id, s.src_file, s.src_offset ${base} AND s.failure_mode_id = ? ORDER BY s.ts DESC, s.id LIMIT ?`,
    )
    const rows = groups.map((g): QueryRow => ({
      fields: {
        mode: g.mode,
        name: names.get(g.mode) ?? SqliteFailureSource.taxonomyName(g.mode),
        steps: g.steps,
        sessions: g.sessions,
        last_time: new Date(g.last_ts).toISOString(),
      },
      evidence: newest.all(...f.params, g.mode, MAX_EVIDENCE) as QueryRow['evidence'],
      evidence_total: g.steps,
    }))
    return { rows, total }
  }

  private static tableNames(db: Database): Map<string, string> {
    const out = new Map<string, string>()
    for (const r of db.query('SELECT id, name FROM failure_mode').all() as { id: string; name: string }[]) out.set(r.id, r.name)
    return out
  }

  private static taxonomyName(id: string): string {
    return FailureModeTaxonomy.MODES.find((m) => m.id === id)?.name ?? id
  }
}
