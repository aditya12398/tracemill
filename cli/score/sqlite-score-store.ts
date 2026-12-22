import { Database } from 'bun:sqlite'

import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { ScoreResult } from './score-result'
import type { CurveAnchorRow, ScoreStore } from './score-store'
import type { Scope } from './scope'
import type { TaskMode } from './task-mode'

const NOT_OPEN = 'score store is not open'

const SAVE_SQL = `INSERT INTO score (scope, scope_id, mode, composite, grade, axes_json, flags_json, weakest, curve_version, judge_id, confidence, computed_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(scope, scope_id, mode, curve_version, judge_id) DO UPDATE SET
  composite = excluded.composite, grade = excluded.grade, axes_json = excluded.axes_json, flags_json = excluded.flags_json,
  weakest = excluded.weakest, confidence = excluded.confidence, computed_at = excluded.computed_at`

interface ScoreRow {
  scope: string; scope_id: string; mode: string; composite: number | null; grade: string | null
  axes_json: string; flags_json: string; weakest: string | null; curve_version: string
  judge_id: string; confidence: string; computed_at: number
}

/** scores and curve anchors in the trajectory database (same file, same migrations) */
export class SqliteScoreStore implements ScoreStore {
  private db: Database | null = null

  open(path: string): void {
    this.close()
    try {
      // creates the file with mode 0600 and migrates it
      const t = new SqliteTrajectoryStore()
      t.open(path)
      t.close()
      const db = new Database(path)
      db.run('PRAGMA busy_timeout = 5000')
      this.db = db
    } catch (e) {
      throw new Error(`score store: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  close(): void {
    this.db?.close()
    this.db = null
  }

  save(result: ScoreResult): void {
    this.need().query(SAVE_SQL).run(
      result.scope.kind, result.scope.id, result.mode, result.composite, result.grade,
      JSON.stringify(result.axes),
      JSON.stringify({ earlyEstimate: result.earlyEstimate, smallSample: result.smallSample, counts: result.counts, notes: result.notes, vsUsual: result.vsUsual }),
      result.weakest, result.curveVersion, result.judgeId, result.confidence, result.computedAt,
    )
  }

  find(scope: Scope, mode: TaskMode): ScoreResult | null {
    const row = this.need()
      .query('SELECT * FROM score WHERE scope = ? AND scope_id = ? AND mode = ? ORDER BY computed_at DESC LIMIT 1')
      .get(scope.kind, scope.id, mode) as ScoreRow | null
    if (!row) return null
    const flags = JSON.parse(row.flags_json)
    return {
      scope: { kind: row.scope as Scope['kind'], id: row.scope_id },
      mode: row.mode as TaskMode,
      composite: row.composite,
      grade: row.grade as ScoreResult['grade'],
      axes: JSON.parse(row.axes_json),
      weakest: row.weakest as ScoreResult['weakest'],
      earlyEstimate: flags.earlyEstimate,
      smallSample: flags.smallSample,
      counts: flags.counts,
      notes: flags.notes,
      ...(flags.vsUsual === undefined ? {} : { vsUsual: flags.vsUsual }),
      curveVersion: row.curve_version,
      judgeId: row.judge_id,
      confidence: row.confidence as ScoreResult['confidence'],
      computedAt: row.computed_at,
    }
  }

  saveCurve(version: string, rows: CurveAnchorRow[]): void {
    const db = this.need()
    const stmt = db.query('INSERT OR IGNORE INTO reference_curve (version, axis, mode, p10, p50, p90, n, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    const now = Date.now()
    db.transaction(() => {
      for (const r of rows) stmt.run(version, r.axis, r.mode, r.p10, r.p50, r.p90, r.n, now)
    })()
  }

  curveRows(version: string): CurveAnchorRow[] {
    return this.need()
      .query('SELECT axis, mode, p10, p50, p90, n FROM reference_curve WHERE version = ? ORDER BY rowid')
      .all(version) as CurveAnchorRow[]
  }

  private need(): Database {
    if (!this.db) throw new Error(NOT_OPEN)
    return this.db
  }
}
