import { LocalModelAllowlist } from '../../hooks/process/settings/local-model-allowlist'
import { UrlPolicy } from '../../hooks/process/settings/url-policy'
import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import { OpenAiCaller, type FetchFn } from './openai-caller'
import { RubricJudge } from './rubric-judge'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

/** a model on this machine (Ollama, LM Studio), only from the Apache-2.0 list, only on a loopback address */
export class LocalOpenAiJudge implements JudgeAdapter {
  readonly id: string
  readonly kind = 'local'
  readonly name: string
  readonly licence = 'Apache-2.0'
  readonly runsWhere = 'this machine'
  private readonly rubric: RubricJudge

  constructor(options: { url: string; model: string; fetch?: FetchFn }) {
    let url: string
    try {
      const parsed = UrlPolicy.parse(options.url)
      if (!UrlPolicy.isLoopback(parsed)) throw new Error('not loopback')
      url = parsed.text
    } catch {
      throw new Error('the local judge only talks to this machine')
    }
    const display = LocalModelAllowlist.match(options.model)
    if (display === null) throw new Error(`${options.model} is not on the list of Apache-2.0 judge models`)
    this.id = `local:${options.model}`
    this.name = `${display} (this machine)`
    this.rubric = new RubricJudge(new OpenAiCaller({ baseUrl: url, model: options.model, keyEnv: null, env: {}, fetch: options.fetch }), 'haiku')
  }

  judge(step: JudgeStep, goal: string): Promise<JudgeResult> {
    return this.rubric.run(step, goal)
  }

  judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    return this.rubric.runTask(input)
  }
}
