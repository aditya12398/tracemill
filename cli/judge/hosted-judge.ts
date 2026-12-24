import { UrlPolicy } from '../../hooks/process/settings/url-policy'
import type { JudgeAdapter, JudgeResult, JudgeStep } from './judge-adapter'
import { JudgeUnavailable } from './judge-unavailable'
import { OpenAiCaller, type FetchFn } from './openai-caller'
import { RubricJudge } from './rubric-judge'
import type { TaskJudgeInput, TaskJudgeResult } from './task-judge-input'

/** a hosted service over https; the key comes from the named environment variable */
export class HostedJudge implements JudgeAdapter {
  readonly id: string
  readonly kind = 'hosted'
  readonly name: string
  readonly licence = 'service terms (not checked)'
  readonly runsWhere = 'off this machine'
  private readonly rubric: RubricJudge

  constructor(options: { url: string; model: string; keyEnv: string; env: Record<string, string | undefined>; fetch?: FetchFn }) {
    const parsed = UrlPolicy.parse(options.url, { httpsOnly: true })
    if (!options.model) throw new JudgeUnavailable('the hosted judge needs a model: config judge.model')
    if (!options.keyEnv) throw new JudgeUnavailable('the hosted judge needs the name of a key variable: config judge.keyEnv')
    if (!options.env[options.keyEnv]) throw new JudgeUnavailable(`the environment variable ${options.keyEnv} is not set`)
    this.id = `hosted:${parsed.host}:${options.model}`
    this.name = `${options.model} at ${parsed.host}`
    this.rubric = new RubricJudge(new OpenAiCaller({ baseUrl: parsed.text, model: options.model, keyEnv: options.keyEnv, env: options.env, fetch: options.fetch }), 'haiku')
  }

  judge(step: JudgeStep, goal: string): Promise<JudgeResult> {
    return this.rubric.run(step, goal)
  }

  judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    return this.rubric.runTask(input)
  }
}
