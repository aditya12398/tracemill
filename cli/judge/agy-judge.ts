import { AGY_DEFAULT_MODEL } from '../../hooks/process/settings/judge-presets'
import { AgyCaller } from './agy-caller'
import type { SpawnFn } from './claude-caller'
import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import { RubricJudge } from './rubric-judge'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

/** Fast judge using the user's own Antigravity CLI (`agy -p`), defaulting to Gemini Hydrogen. */
export class AgyJudge implements JudgeAdapter {
  readonly id: string
  readonly kind = 'agy'
  readonly name: string
  readonly licence = 'Google / Antigravity terms (your account)'
  readonly runsWhere = 'your agy'
  private readonly rubric: RubricJudge

  constructor(options: { bin?: string; model?: string; spawn?: SpawnFn; timeoutMs?: number; cwd?: string } = {}) {
    const model = options.model ?? AGY_DEFAULT_MODEL
    this.id = `agy:${model}`
    this.name = model === AGY_DEFAULT_MODEL ? 'Gemini Hydrogen (your agy)' : `${model} (your agy)`
    this.rubric = new RubricJudge(new AgyCaller({ ...options, model }), 'haiku')
  }

  judge(step: JudgeStep, goal: string): Promise<JudgeResult> {
    return this.rubric.run(step, goal)
  }

  judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    return this.rubric.runTask(input)
  }
}
