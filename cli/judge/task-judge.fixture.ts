import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

/** a task as the judge sees it, for tests; override what the test needs */
export function taskInput(over: Partial<TaskJudgeInput> = {}): TaskJudgeInput {
  return {
    sessionId: 's', taskId: 'T-1', request: 'fix the parser', taskType: 'bugfix', stepCount: 3, failedSteps: 1, tests: 'passed', committed: true,
    steps: [
      { id: 'a', tool: 'Edit', cmd_head: '', cmd_sub: '', outcome: 'ok', files: ['src/p.ts'] },
      { id: 'b', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'fail', files: [] },
      { id: 'c', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'ok', files: [] },
    ],
    ...over,
  }
}

/** a judge that answers from a script and remembers what it was asked; it reaches nothing */
export class ScriptedJudge implements JudgeAdapter {
  readonly id = 'fake'
  readonly kind = 'claude'
  readonly name = 'Fake'
  readonly licence = 'none'
  readonly runsWhere = 'your Claude'
  readonly asked: string[] = []

  constructor(
    private readonly onTask: (input: TaskJudgeInput, n: number) => TaskJudgeResult | Error,
    private readonly onStep: (step: JudgeStep) => JudgeResult | Error = () => ({ verdict: 'yes', reason: '', tokens: 100 }),
  ) {}

  async judge(step: JudgeStep): Promise<JudgeResult> {
    this.asked.push(`step ${step.id}`)
    const r = this.onStep(step)
    if (r instanceof Error) throw r
    return r
  }

  async judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    const n = this.asked.filter((a) => a.startsWith('task')).length
    this.asked.push(`task ${input.sessionId}/${input.taskId}`)
    const r = this.onTask(input, n)
    if (r instanceof Error) throw r
    return r
  }
}
