import { JudgeRubric } from './judge-rubric'
import type { JudgeRow } from './judge-store'

export type JudgeTested = 'untested' | 'passed' | 'failed'

/** whether a judge's test on the current rubric is good enough for its answers to count toward Quality */
export class JudgeStanding {
  /** right answers needed out of 30 (the same share for a larger set) */
  static readonly PASS = 29
  private static readonly NEEDED = 30

  static of(row: JudgeRow | null): JudgeTested {
    if (row === null || row.tested_right === null || row.tested_of === null) return 'untested'
    if (row.rubric_version !== JudgeRubric.VERSION || row.tested_of < JudgeStanding.NEEDED) return 'untested'
    return row.tested_right * JudgeStanding.NEEDED >= JudgeStanding.PASS * row.tested_of ? 'passed' : 'failed'
  }
}
