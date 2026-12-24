import type { Database } from 'bun:sqlite'

import type { TaskKey } from './task-judge-input'
import type { TaskJudgment, TaskJudgmentStore } from './task-judgment-store'

/** the SQL of every TaskJudgmentStore method */
export class TaskJudgmentSql implements TaskJudgmentStore {
  /** the task still has the steps it had when it was judged; with others, the answer is about work that has gone on since. A task no longer in the database makes no answer old. */
  static readonly CURRENT = 'NOT EXISTS (SELECT 1 FROM task t WHERE t.session_id = task_judgment.session_id AND t.task_id = task_judgment.task_id AND t.step_count <> task_judgment.step_count)'

  constructor(private readonly db: Database) {}

  get(task: TaskKey, judgeId: string, rubricVersion: number): TaskJudgment | null {
    return (this.db.query(
      `SELECT session_id, task_id, judge_id, rubric_version, verdict, evidence_step_id, reason, tokens, step_count FROM task_judgment WHERE session_id = ? AND task_id = ? AND judge_id = ? AND rubric_version = ? AND ${TaskJudgmentSql.CURRENT}`,
    ).get(task.sessionId, task.taskId, judgeId, rubricVersion) as TaskJudgment | null) ?? null
  }

  put(j: TaskJudgment): void {
    this.db.query(
      `INSERT INTO task_judgment (session_id, task_id, judge_id, rubric_version, verdict, evidence_step_id, reason, tokens, step_count, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id, task_id, judge_id, rubric_version) DO UPDATE SET verdict = excluded.verdict, evidence_step_id = excluded.evidence_step_id,
       reason = excluded.reason, tokens = excluded.tokens, step_count = excluded.step_count, created = excluded.created`,
    ).run(j.session_id, j.task_id, j.judge_id, j.rubric_version, j.verdict, j.evidence_step_id, j.reason, j.tokens, j.step_count, Date.now())
  }

  answered(judgeId: string): boolean {
    return this.db.query('SELECT 1 FROM task_judgment WHERE judge_id = ? LIMIT 1').get(judgeId) !== null
  }

  recordTest(judgeId: string, rubricVersion: number, right: number, of: number, few: number): void {
    const r = this.db.query('UPDATE judge SET task_tested_right = ?, task_tested_of = ?, task_tested_few = ?, task_rubric_version = ? WHERE id = ?').run(right, of, few, rubricVersion, judgeId)
    if (r.changes === 0) throw new Error('the judge is not in the database')
  }

  tokensUsed(judgeId: string, rubricVersion: number): number {
    return (this.db.query('SELECT COALESCE(SUM(tokens), 0) AS n FROM task_judgment WHERE judge_id = ? AND rubric_version = ?').get(judgeId, rubricVersion) as { n: number }).n
  }
}
