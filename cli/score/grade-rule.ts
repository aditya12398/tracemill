export type Grade = 'A' | 'B' | 'C' | 'D' | 'E'

export interface GradeRule {
  grade(composite: number, axisScores: number[]): Grade
}
