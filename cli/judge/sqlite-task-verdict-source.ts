import { Database } from 'bun:sqlite'

import { JudgeStanding, type JudgeTested } from './judge-standing'
import type { JudgeRow } from './judge-store'
import type { TaskVerdict } from './task-judge-input'
import { taskIdOf, type TaskMark } from './task-mark'
import type { TaskMarkStore } from './task-mark-store'
import { TaskRubric } from './task-rubric'
import type { TaskVerdictFacts, TaskVerdictSource } from './task-verdict-source'

const TASKS_SINCE = 11
interface Answer { task: string; verdict: TaskVerdict; evidence: string | null }

/** the marks file and one judge's stored answers, read once and read-only; it asks no judge */
export class SqliteTaskVerdictSource implements TaskVerdictSource {
  private readonly marks: Map<string, TaskVerdict>
  private readonly answers = new Map<string, Answer>()
  private readonly standing: JudgeTested = 'untested'

  private constructor(dbPath: string, marks: TaskMark[], judgeId: string | null) {
    this.marks = new Map(marks.map((m) => [taskIdOf(m.input), m.mark]))
    const db = new Database(dbPath, { readonly: true })
    try {
      db.run('PRAGMA busy_timeout = 5000')
      const { user_version: version } = db.query('PRAGMA user_version').get() as { user_version: number }
      if (judgeId === null || version < TASKS_SINCE) return
      this.standing = JudgeStanding.ofTasks(db.query('SELECT * FROM judge WHERE id = ?').get(judgeId) as JudgeRow | null)
      const rows = db.query(
        "SELECT session_id || '/' || task_id AS task, verdict, evidence_step_id AS evidence FROM task_judgment WHERE judge_id = ? AND rubric_version = ?",
      ).all(judgeId, TaskRubric.VERSION) as Answer[]
      for (const r of rows) this.answers.set(r.task, r)
    } finally {
      db.close()
    }
  }

  /** judgeId: the judge in use, null when the check is off; throws when the marks file is not valid */
  static async open(dbPath: string, marks: TaskMarkStore, judgeId: string | null): Promise<SqliteTaskVerdictSource> {
    return new SqliteTaskVerdictSource(dbPath, await marks.load(), judgeId)
  }

  verdictFor(taskId: string): TaskVerdictFacts {
    const a = this.answers.get(taskId)
    return { mark: this.marks.get(taskId) ?? null, judge: a?.verdict ?? null, judgeStanding: this.standing, evidenceStepId: a?.evidence ?? null }
  }
}
