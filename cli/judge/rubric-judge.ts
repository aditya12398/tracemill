import type { JudgeResult, JudgeStep } from './judge-adapter'
import { JudgeRubric } from './judge-rubric'
import type { ModelCaller } from './model-caller'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'
import { TaskRubric } from './task-rubric'
import { TaskVerdictParser } from './task-verdict-parser'
import { VerdictParser } from './verdict-parser'

/** The shared judging step: one call to the caller, the reply read as data. No file, network or process access of its own. */
export class RubricJudge {
  constructor(private readonly caller: ModelCaller, private readonly model: 'haiku' | 'sonnet') {}

  async run(step: JudgeStep, goal: string): Promise<JudgeResult> {
    const { text, tokens } = await this.caller.complete(JudgeRubric.prompt(step, goal), { model: this.model, maxTokens: 100 })
    return { ...VerdictParser.parse(text), tokens: RubricJudge.whole(tokens) }
  }

  async runTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    const { text, tokens } = await this.caller.complete(TaskRubric.prompt(input), { model: this.model, maxTokens: 120, system: TaskRubric.SYSTEM })
    return { ...TaskVerdictParser.parse(text, input), tokens: RubricJudge.whole(tokens) }
  }

  private static whole(tokens: number): number {
    return Number.isFinite(tokens) ? Math.max(0, Math.round(tokens)) : 0
  }
}
