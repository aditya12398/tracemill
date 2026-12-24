import { JudgeRubric } from './judge-rubric'
import type { JudgeRow } from './judge-store'
import { TaskRubric } from './task-rubric'

export type JudgeTested = 'untested' | 'passed' | 'failed'

/** whether a judge's test on the current rubric is good enough for its answers to count toward Quality */
export class JudgeStanding {
  /** right answers needed out of 30 (the same share for a larger set) */
  static readonly PASS = 29
  /** the same for the test on whole tasks */
  static readonly TASK_PASS = 27
  private static readonly NEEDED = 30
  /** of 30 marked tasks, how many must be done and how many not done (one in five, also of a larger set): with fewer, a judge that always gives the same answer would pass */
  static readonly EACH = 6

  /** the same share of a larger set, rounded up */
  static each(of: number): number {
    return Math.max(JudgeStanding.EACH, Math.ceil((of * JudgeStanding.EACH) / JudgeStanding.NEEDED))
  }

  static of(row: JudgeRow | null): JudgeTested {
    if (row === null || row.tested_right === null || row.tested_of === null) return 'untested'
    if (row.rubric_version !== JudgeRubric.VERSION) return 'untested'
    return JudgeStanding.reached(row.tested_right, row.tested_of, JudgeStanding.PASS)
  }

  /** the test on whole tasks; it stands apart from the test on steps */
  static ofTasks(row: JudgeRow | null): JudgeTested {
    if (row === null || row.task_tested_right == null || row.task_tested_of == null || row.task_rubric_version !== TaskRubric.VERSION) return 'untested'
    if ((row.task_tested_few ?? 0) < JudgeStanding.each(row.task_tested_of)) return 'untested'
    return JudgeStanding.reached(row.task_tested_right, row.task_tested_of, JudgeStanding.TASK_PASS)
  }

  private static reached(right: number, of: number, pass: number): JudgeTested {
    if (of < JudgeStanding.NEEDED) return 'untested'
    return right * JudgeStanding.NEEDED >= pass * of ? 'passed' : 'failed'
  }
}
