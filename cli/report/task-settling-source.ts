import { Database } from 'bun:sqlite'

import { Redactor } from '../../hooks/process/redactor'
import { JudgeText } from '../judge/judge-text'
import { SqliteTaskVerdictSource } from '../judge/sqlite-task-verdict-source'
import { TASK_MARK_TARGET, type TaskMark } from '../judge/task-mark'
import type { TaskVerdict } from '../judge/task-judge-input'
import type { TaskMarkStore } from '../judge/task-mark-store'
import { WilsonRange } from '../judge/wilson-range'
import { SuccessMeasure } from '../score/success-measure'
import type { TaskFacts } from '../score/task-facts'
import { TaskSettler } from '../score/task-settler'
import type { TaskSettling } from './task-settling'

/** The user's marks and the judge in use, read once for a report: `settler` decides each task in the score, `of` says who decided. */
export class TaskSettlingSource {
  private constructor(private readonly dbPath: string, private readonly verdicts: SqliteTaskVerdictSource, readonly settler: TaskSettler) {}

  /** a marks file that cannot be read is kept as `marksError`: the score must not count as if there were no marks */
  static async open(dbPath: string, marks: Pick<TaskMarkStore, 'load'>, judgeId: string | null): Promise<TaskSettlingSource> {
    let marksError: string | null = null
    let loaded: TaskMark[] = []
    try {
      loaded = await marks.load()
    } catch (e) {
      marksError = Redactor.text(e instanceof Error ? e.message : String(e))
    }
    const verdicts = await SqliteTaskVerdictSource.open(dbPath, { load: async () => loaded }, judgeId)
    return new TaskSettlingSource(dbPath, verdicts, marksError === null ? TaskSettler.with(verdicts, judgeId) : TaskSettler.marksUnreadable(marksError))
  }

  /** the answer of the judge in use about one task; null when it has none */
  verdict(taskId: string): TaskVerdict | null {
    return this.verdicts.verdictFor(taskId).judge
  }

  /** over the tasks Success looks at: the finished ones among `tasks` */
  of(tasks: TaskFacts[]): TaskSettling {
    const success = new SuccessMeasure(this.settler)
    const { test, tests, standing, sureMarks } = this.verdicts
    const out: TaskSettling = {
      counts: { mark: 0, logs: 0, judge: 0, open: 0 }, by: {}, disagreements: [], judged: 0,
      marked: { sure: sureMarks, needed: TASK_MARK_TARGET },
      test: test === null ? null : { ...test, ...WilsonRange.of(test.right, test.of) },
      standing, tests,
      ...(this.settler.marksError === null ? {} : { marksError: this.settler.marksError }),
    }
    const db = new Database(this.dbPath, { readonly: true })
    try {
      const head = db.query('SELECT prompt_head FROM task WHERE id = ?')
      for (const task of tasks) {
        if (!task.finished) continue
        const s = success.settle(task)
        out.counts[s.by]++
        out.by[task.taskId] = s.by
        if (this.verdict(task.taskId) !== null) out.judged++
        if (s.disagreement === null) continue
        const request = JudgeText.clean((head.get(task.taskId) as { prompt_head: string } | null)?.prompt_head ?? '')
        out.disagreements.push({ taskId: task.taskId, request, ...s.disagreement })
      }
    } finally {
      db.close()
    }
    return out
  }
}
