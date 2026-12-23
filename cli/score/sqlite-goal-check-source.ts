import { Database } from 'bun:sqlite'

import { JudgeStanding } from '../judge/judge-standing'
import type { JudgeRow } from '../judge/judge-store'
import type { GoalCheckSource } from './goal-check-source'

const SQL = `SELECT s.session_id || '/' || s.task_id AS task, j.verdict AS verdict, COUNT(*) AS n FROM judgment j JOIN step s ON s.id = j.step_id
WHERE j.judge_id = ? AND j.rubric_version = ? GROUP BY s.session_id, s.task_id, j.verdict`

interface Verdicts { yes: number; no: number; unsure: number }

/** the AI check's cached answers per task, read from the trajectory database (read-only); a judge that has not passed its test gives none */
export class SqliteGoalCheckSource implements GoalCheckSource {
  private readonly db: Database
  private readonly ready: boolean
  private readonly passed: boolean
  /** every task's counts, read once: a query per task grew with tasks times answers */
  private byTask: Map<string, Verdicts> | null = null

  constructor(dbPath: string, private readonly judge: string | null, private readonly rubricVersion: number) {
    this.db = new Database(dbPath, { readonly: true })
    this.db.run('PRAGMA busy_timeout = 5000')
    this.ready = (this.db.query('PRAGMA user_version').get() as { user_version: number }).user_version >= 7
    this.passed = this.ready && judge !== null && JudgeStanding.of(this.judgeRow(judge)) === 'passed'
  }

  judgeId(): string | null {
    return this.passed ? this.judge : null
  }

  verdictsFor(taskId: string): Verdicts | null {
    if (this.judge === null || !this.passed) return null
    this.byTask ??= this.load(this.judge)
    return this.byTask.get(taskId) ?? null
  }

  close(): void {
    this.db.close()
  }

  private load(judge: string): Map<string, Verdicts> {
    const out = new Map<string, Verdicts>()
    for (const r of this.db.query(SQL).all(judge, this.rubricVersion) as { task: string; verdict: string; n: number }[]) {
      const counts = out.get(r.task) ?? { yes: 0, no: 0, unsure: 0 }
      if (r.verdict === 'yes' || r.verdict === 'no' || r.verdict === 'unsure') counts[r.verdict] = r.n
      out.set(r.task, counts)
    }
    return out
  }

  private judgeRow(id: string): JudgeRow | null {
    return (this.db.query('SELECT * FROM judge WHERE id = ?').get(id) as JudgeRow | null) ?? null
  }
}
