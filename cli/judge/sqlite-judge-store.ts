import { Database } from 'bun:sqlite'
import { existsSync } from 'node:fs'

import type { JudgeIdentity, JudgeRow, JudgeStore, Judgment } from './judge-store'
import { TaskJudgmentSql } from './task-judgment-sql'
import type { TaskJudgmentStore } from './task-judgment-store'

const TASKS_SINCE = 11
const NOT_OPEN = 'judge store is not open'

/** judges and judgments in the trajectory database; never creates the file */
export class SqliteJudgeStore implements JudgeStore {
  private db: Database | null = null
  tasks: TaskJudgmentStore | null = null

  open(path: string): void {
    this.close()
    if (!existsSync(path)) throw new Error('judge store: database not found')
    const db = new Database(path)
    let version: number
    try {
      db.run('PRAGMA busy_timeout = 5000')
      version = (db.query('PRAGMA user_version').get() as { user_version: number }).user_version
      if (version < 7) throw new Error('database needs migration: run migrate')
    } catch (e) {
      db.close()
      throw new Error(`judge store: ${e instanceof Error ? e.message : String(e)}`)
    }
    this.db = db
    this.tasks = version >= TASKS_SINCE ? new TaskJudgmentSql(db) : null
  }

  close(): void {
    this.db?.close()
    this.db = null
    this.tasks = null
  }

  saveJudge(row: JudgeIdentity): void {
    const db = this.need()
    db.transaction(() => {
      const old = db.query('SELECT rubric_version FROM judge WHERE id = ?').get(row.id) as { rubric_version: number } | null
      if (old === null) {
        db.query('INSERT INTO judge (id, kind, name, licence, runs_where, rubric_version) VALUES (?, ?, ?, ?, ?, ?)')
          .run(row.id, row.kind, row.name, row.licence, row.runs_where, row.rubric_version)
      } else {
        const reset = old.rubric_version !== row.rubric_version
        db.query(`UPDATE judge SET kind = ?, name = ?, licence = ?, runs_where = ?, rubric_version = ?${reset ? ', tested_right = NULL, tested_of = NULL' : ''} WHERE id = ?`)
          .run(row.kind, row.name, row.licence, row.runs_where, row.rubric_version, row.id)
      }
    })()
  }

  judgeRow(judgeId: string): JudgeRow | null {
    return (this.need().query('SELECT * FROM judge WHERE id = ?').get(judgeId) as JudgeRow | null) ?? null
  }

  getJudgment(stepId: string, judgeId: string, rubricVersion: number): Judgment | null {
    return (this.need().query(
      'SELECT step_id, judge_id, rubric_version, verdict, reason, tokens FROM judgment WHERE step_id = ? AND judge_id = ? AND rubric_version = ?',
    ).get(stepId, judgeId, rubricVersion) as Judgment | null) ?? null
  }

  putJudgment(j: Judgment): void {
    this.need().query(
      `INSERT INTO judgment (step_id, judge_id, rubric_version, verdict, reason, tokens, created) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(step_id, judge_id, rubric_version) DO UPDATE SET verdict = excluded.verdict, reason = excluded.reason, tokens = excluded.tokens, created = excluded.created`,
    ).run(j.step_id, j.judge_id, j.rubric_version, j.verdict, j.reason, j.tokens, Date.now())
  }

  /** many answers in one write: all are saved, or none */
  putJudgments(list: Judgment[]): void {
    this.need().transaction(() => list.forEach((j) => this.putJudgment(j)))()
  }

  recordTest(judgeId: string, rubricVersion: number, right: number, of: number): void {
    const r = this.need().query('UPDATE judge SET tested_right = ?, tested_of = ? WHERE id = ? AND rubric_version = ?').run(right, of, judgeId, rubricVersion)
    if (r.changes === 0) throw new Error('rubric version mismatch')
  }

  tokensUsed(judgeId: string, rubricVersion: number): number {
    const r = this.need().query('SELECT COALESCE(SUM(tokens), 0) AS n FROM judgment WHERE judge_id = ? AND rubric_version = ?').get(judgeId, rubricVersion) as { n: number }
    return r.n
  }

  private need(): Database {
    if (this.db === null) throw new Error(NOT_OPEN)
    return this.db
  }
}
