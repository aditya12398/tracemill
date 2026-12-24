import type { StepRow } from '../trajectory/step-row'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

export type JudgeVerdict = 'yes' | 'no' | 'unsure'
export type JudgeStep = Pick<StepRow, 'id' | 'stage' | 'tool' | 'cmd_head' | 'cmd_sub' | 'outcome' | 'files'> & {
  /** what the rules already know about the step; absent when unknown */
  context?: { taskType?: string; failedInTask?: number; stepsInTask?: number }
}
export interface JudgeResult { verdict: JudgeVerdict; reason: string; tokens: number }

export interface JudgeAdapter {
  /** stable, stored in the database */
  readonly id: string
  readonly kind: 'claude' | 'agy' | 'local' | 'hosted' | 'endpoint' | 'jev'
  /** for people, e.g. 'Claude Haiku (your Claude)' */
  readonly name: string
  readonly licence: string
  readonly runsWhere: 'this machine' | 'your Claude' | 'your agy' | 'off this machine'
  /** throws JudgeUnavailable when the judge cannot be reached at all */
  judge(step: JudgeStep, goal: string): Promise<JudgeResult>
  /** was the task's request done? throws as judge does */
  judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult>
}
