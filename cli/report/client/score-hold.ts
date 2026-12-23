import type { ProcessEvent } from '../../../hooks/process/event'
import type { AxisScore, ScoreResult } from '../../score/score-result'
import { GradeHold } from './grade-hold'
import { SuccessEvidence } from './success-evidence'

/** The one rule for "what holds the score back": the lowest area that counts in the score (weight above 0, measured). */
export class ScoreHold {
  /** an area scoring this or more is in the good band */
  static readonly GOOD_FROM = 70

  /** the lowest measured area with weight; an area with no weight does not count in the score, so it never holds it back */
  static weakest(score: Pick<ScoreResult, 'axes'>, events: ProcessEvent[]): AxisScore | null {
    let low: AxisScore | null = null
    for (const a of score.axes) {
      if (a.dropped !== null || a.score === null || a.weight <= 0) continue
      if (SuccessEvidence.isMissing(a, events)) continue
      if (low === null || a.score < (low.score as number)) low = a
    }
    return low
  }

  /** the weakest counted area when it is under the good band or the grade is held back by it; else null */
  static holding(score: Pick<ScoreResult, 'axes' | 'composite' | 'grade'>, events: ProcessEvent[]): AxisScore | null {
    const low = ScoreHold.weakest(score, events)
    if (low === null) return null
    if ((low.score as number) < ScoreHold.GOOD_FROM) return low
    const held = score.composite !== null && GradeHold.by(score.composite, score.grade, score.axes) !== null
    return held ? low : null
  }

  /** "an A", "a B": the article that goes with a grade letter */
  static withArticle(grade: string): string {
    return `${/^[AEF]/i.test(grade) ? 'an' : 'a'} ${grade}`
  }
}
