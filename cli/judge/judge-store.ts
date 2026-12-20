import type { JudgeVerdict } from './judge-adapter'

export interface JudgeRow { id: string; kind: string; name: string; licence: string; runs_where: string; rubric_version: number; tested_right: number | null; tested_of: number | null }
export interface Judgment { step_id: string; judge_id: string; rubric_version: number; verdict: JudgeVerdict; reason: string; tokens: number }

export interface JudgeStore {
  /** path of trajectories.db, already migrated to version 7 */
  open(path: string): void
  close(): void
  saveJudge(row: Omit<JudgeRow, 'tested_right' | 'tested_of'>): void
  judgeRow(judgeId: string): JudgeRow | null
  getJudgment(stepId: string, judgeId: string, rubricVersion: number): Judgment | null
  putJudgment(j: Judgment): void
  recordTest(judgeId: string, rubricVersion: number, right: number, of: number): void
  /** sum of judgment.tokens */
  tokensUsed(judgeId: string, rubricVersion: number): number
}
