import { Database } from 'bun:sqlite'

import { JudgeStanding } from '../judge/judge-standing'
import type { JudgeRow } from '../judge/judge-store'
import type { GoalCheckSource } from './goal-check-source'

const SQL = `SELECT j.verdict AS verdict, COUNT(*) AS n FROM judgment j JOIN step s ON s.id = j.step_id
WHERE s.session_id = ? AND s.task_id = ? AND j.judge_id = ? AND j.rubric_version = ? GROUP BY j.verdict`

/** the AI check's cached answers per task, read from the trajectory database (read-only); a judge that has not passed its test gives none */
export class SqliteGoalCheckSource implements GoalCheckSource {
  private readonly db: Database
  private readonly ready: boolean
  private readonly passed: boolean

  constructor(dbPath: string, private readonly judge: string | null, private readonly rubricVersion: number) {
    this.db = new Database(dbPath, { readonly: true })
    this.db.run('PRAGMA busy_timeout = 5000')
    this.ready = (this.db.query('PRAGMA user_version').get() as { user_version: number }).user_version >= 7
    this.passed = this.ready && judge !== null && JudgeStanding.of(this.judgeRow(judge)) === 'passed'
  }

  judgeId(): string | null {
    return this.passed ? this.judge : null
  }

  verdictsFor(taskId: string): { yes: number; no: number; unsure: number } | null {
    if (this.judge === null || !this.passed) return null
    const cut = taskId.indexOf('/')
    if (cut < 0) return null
    const rows = this.db.query(SQL).all(taskId.slice(0, cut), taskId.slice(cut + 1), this.judge, this.rubricVersion) as { verdict: string; n: number }[]
    if (rows.length === 0) return null
    const out = { yes: 0, no: 0, unsure: 0 }
    for (const r of rows) if (r.verdict === 'yes' || r.verdict === 'no' || r.verdict === 'unsure') out[r.verdict] = r.n
    return out
  }

  close(): void {
    this.db.close()
  }

  private judgeRow(id: string): JudgeRow | null {
    return (this.db.query('SELECT * FROM judge WHERE id = ?').get(id) as JudgeRow | null) ?? null
  }
}
