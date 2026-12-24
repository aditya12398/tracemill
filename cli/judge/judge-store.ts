import type { JudgeVerdict } from './judge-adapter'
import type { TaskJudgmentStore } from './task-judgment-store'

export interface JudgeRow { id: string; kind: string; name: string; licence: string; runs_where: string; rubric_version: number; tested_right: number | null; tested_of: number | null
  /** the test on whole tasks; absent in a database from before version 11 */
  task_tested_right?: number | null; task_tested_of?: number | null; /** how many of those marks have the rarer answer */ task_tested_few?: number | null; task_rubric_version?: number | null
}
export type JudgeIdentity = Pick<JudgeRow, 'id' | 'kind' | 'name' | 'licence' | 'runs_where' | 'rubric_version'>
export interface Judgment { step_id: string; judge_id: string; rubric_version: number; verdict: JudgeVerdict; reason: string; tokens: number }

export interface JudgeStore {
  /** answers about whole tasks; null in a database from before version 11 */
  readonly tasks: TaskJudgmentStore | null
  /** path of trajectories.db, already migrated to version 7 */
  open(path: string): void
  close(): void
  saveJudge(row: JudgeIdentity): void
  judgeRow(judgeId: string): JudgeRow | null
  getJudgment(stepId: string, judgeId: string, rubricVersion: number): Judgment | null
  putJudgment(j: Judgment): void
  recordTest(judgeId: string, rubricVersion: number, right: number, of: number): void
  /** sum of judgment.tokens */
  tokensUsed(judgeId: string, rubricVersion: number): number
}
