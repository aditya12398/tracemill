import type { Grade, GradeRule } from './grade-rule'

/** A 85 and no axis under 60; B 70 and none under 50; C 55; D 40; else E */
export class FixedGradeRule implements GradeRule {
  grade(composite: number, axisScores: number[]): Grade {
    const min = axisScores.length ? Math.min(...axisScores) : Infinity
    if (composite >= 85 && min >= 60) return 'A'
    if (composite >= 70 && min >= 50) return 'B'
    if (composite >= 55) return 'C'
    if (composite >= 40) return 'D'
    return 'E'
  }
}
