import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import { ClaudeCaller, type SpawnFn } from './claude-caller'
import { RubricJudge } from './rubric-judge'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

/** the user's own Claude (Haiku) through `claude -p` */
export class ClaudeJudge implements JudgeAdapter {
  readonly id = 'claude-haiku'
  readonly kind = 'claude'
  readonly name = process.env.ANTHROPIC_DEFAULT_HAIKU_MODEL
    ? `${process.env.ANTHROPIC_DEFAULT_HAIKU_MODEL} (your Claude)`
    : 'Claude Haiku (your Claude)'
  readonly licence = 'Anthropic terms (your plan)'
  readonly runsWhere = 'your Claude'
  private readonly rubric: RubricJudge

  constructor(options: { spawn?: SpawnFn; bin?: string; timeoutMs?: number; cwd?: string } = {}) {
    this.rubric = new RubricJudge(new ClaudeCaller(options), 'haiku')
  }

  judge(step: JudgeStep, goal: string): Promise<JudgeResult> {
    return this.rubric.run(step, goal)
  }

  judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    return this.rubric.runTask(input)
  }
}
