import { UrlPolicy } from '../../hooks/process/settings/url-policy'
import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import { JudgeUnavailable } from './judge-unavailable'
import { OpenAiCaller, type FetchFn } from './openai-caller'
import { RubricJudge } from './rubric-judge'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

/** the user's own OpenAI-compatible endpoint; the key is optional */
export class EndpointJudge implements JudgeAdapter {
  readonly id: string
  readonly kind = 'endpoint'
  readonly name: string
  readonly licence = 'unknown (your endpoint)'
  readonly runsWhere: 'this machine' | 'off this machine'
  private readonly rubric: RubricJudge

  constructor(options: { url: string; model: string; keyEnv: string | null; env: Record<string, string | undefined>; fetch?: FetchFn }) {
    const parsed = UrlPolicy.parse(options.url)
    if (!options.model) throw new JudgeUnavailable('the endpoint judge needs a model: config judge.model')
    if (options.keyEnv && !options.env[options.keyEnv]) throw new JudgeUnavailable(`the environment variable ${options.keyEnv} is not set`)
    this.id = `endpoint:${parsed.host}:${options.model}`
    this.name = `${options.model} at ${parsed.host}`
    this.runsWhere = UrlPolicy.isLoopback(parsed) ? 'this machine' : 'off this machine'
    this.rubric = new RubricJudge(new OpenAiCaller({ baseUrl: parsed.text, model: options.model, keyEnv: options.keyEnv || null, env: options.env, fetch: options.fetch }), 'haiku')
  }

  judge(step: JudgeStep, goal: string): Promise<JudgeResult> {
    return this.rubric.run(step, goal)
  }

  judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    return this.rubric.runTask(input)
  }
}
