import { AXIS_LABELS, type AxisId } from '../../score/axis-id'
import { FixedGradeRule } from '../../score/fixed-grade-rule'

/** Why a score has a lower grade than its number: the weakest weighted area holds it back. One rule for Overview and Score. */
export class GradeHold {
  /** "Autonomy 32", or null when the grade is what the number alone gives */
  static by(composite: number, grade: string | null, axes: readonly { axis: string; score: number | null; weight: number }[]): string | null {
    if (grade === null || grade === new FixedGradeRule().grade(composite, [])) return null
    const low = axes.filter((a) => a.weight > 0 && a.score !== null).sort((a, b) => a.score! - b.score!)[0]
    if (low === undefined) return null
    const label = AXIS_LABELS[low.axis as AxisId] ?? low.axis
    return `${label} at ${Math.round(low.score!)} of 100`
  }
}
