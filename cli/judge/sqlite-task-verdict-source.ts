import { Database } from 'bun:sqlite'

import { JudgeStanding, type JudgeTested } from './judge-standing'
import type { JudgeRow } from './judge-store'
import type { TaskVerdict } from './task-judge-input'
import { taskIdOf, type TaskMark } from './task-mark'
import { TaskJudgmentSql } from './task-judgment-sql'
import type { TaskMarkStore } from './task-mark-store'
import { TaskMarker } from './task-marker'
import { TaskRubric } from './task-rubric'
import type { TaskVerdictFacts, TaskVerdictSource } from './task-verdict-source'

const TASKS_SINCE = 11
interface Answer { task: string; verdict: TaskVerdict; evidence: string | null }

/** the marks file and one judge's stored answers, read once and read-only; it asks no judge */
export class SqliteTaskVerdictSource implements TaskVerdictSource {
  private readonly marks: Map<string, TaskVerdict>
  private readonly answers = new Map<string, Answer>()
  readonly standing: JudgeTested = 'untested'
  /** the judge's test on marked tasks, on the current rubric; null when there is none */
  readonly test: { right: number; of: number } | null = null
  /** the last test on marked tasks of each kind of judge, on the current rubric */
  readonly tests: Record<string, { right: number; of: number }> = {}
  /** tasks the user marked done or not done, in all projects */
  readonly sureMarks: number

  private constructor(dbPath: string, marks: TaskMark[], judgeId: string | null) {
    this.marks = new Map(marks.map((m) => [taskIdOf(m.input), m.mark]))
    this.sureMarks = TaskMarker.sure(marks).length
    const db = new Database(dbPath, { readonly: true })
    try {
      db.run('PRAGMA busy_timeout = 5000')
      const { user_version: version } = db.query('PRAGMA user_version').get() as { user_version: number }
      if (version < TASKS_SINCE) return
      const tested = db.query('SELECT kind, task_tested_right AS right, task_tested_of AS of FROM judge WHERE task_rubric_version = ? AND task_tested_of > 0 ORDER BY rowid').all(TaskRubric.VERSION) as { kind: string; right: number; of: number }[]
      for (const t of tested) this.tests[t.kind] = { right: t.right, of: t.of }
      if (judgeId === null) return
      const row = db.query('SELECT * FROM judge WHERE id = ?').get(judgeId) as JudgeRow | null
      this.standing = JudgeStanding.ofTasks(row)
      if (row?.task_tested_right != null && row.task_tested_of && row.task_rubric_version === TaskRubric.VERSION) this.test = { right: row.task_tested_right, of: row.task_tested_of }
      const rows = db.query(
        `SELECT session_id || '/' || task_id AS task, verdict, evidence_step_id AS evidence FROM task_judgment WHERE judge_id = ? AND rubric_version = ? AND ${TaskJudgmentSql.CURRENT}`,
      ).all(judgeId, TaskRubric.VERSION) as Answer[]
      for (const r of rows) this.answers.set(r.task, r)
    } finally {
      db.close()
    }
  }

  /** judgeId: the judge in use, null when the check is off; throws when the marks file is not valid */
  static async open(dbPath: string, marks: Pick<TaskMarkStore, 'load'>, judgeId: string | null): Promise<SqliteTaskVerdictSource> {
    return new SqliteTaskVerdictSource(dbPath, await marks.load(), judgeId)
  }

  verdictFor(taskId: string): TaskVerdictFacts {
    const a = this.answers.get(taskId)
    return { mark: this.marks.get(taskId) ?? null, judge: a?.verdict ?? null, judgeStanding: this.standing, evidenceStepId: a?.evidence ?? null }
  }
}
