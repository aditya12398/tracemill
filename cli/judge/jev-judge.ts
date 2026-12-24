import { JEV_JUDGE } from '../../hooks/process/settings/judge-presets'
import { JevCaller, type JevAnswer } from './jev-caller'
import type { JudgeAdapter, JudgeResult, JudgeStep, JudgeVerdict } from './judge-adapter'
import { JudgeRubric } from './judge-rubric'
import { JudgeUnavailable } from './judge-unavailable'
import type { FetchFn } from './openai-caller'
import type { TaskJudgeInput, TaskJudgeResult, TaskVerdict } from './task-judge-input'
import { TaskRubric } from './task-rubric'
import { TaskVerdictParser } from './task-verdict-parser'

/** TypeSafe's Jev: the same rubric as the other judges, split into state, instructions and criteria */
export class JevJudge implements JudgeAdapter {
  /** a less sure answer counts as unsure */
  static readonly MIN_CONFIDENCE = 0.7
  readonly id: string
  readonly kind = 'jev'
  readonly name: string
  readonly licence = 'TypeSafe terms (your key)'
  readonly runsWhere = 'off this machine'
  private readonly caller: JevCaller

  constructor(options: { model: string | null; keyEnv: string | null; env: Record<string, string | undefined>; fetch?: FetchFn; wait?: (ms: number) => Promise<void> }) {
    const model = options.model ?? JEV_JUDGE.defaultModel
    const keyEnv = options.keyEnv ?? JEV_JUDGE.defaultKeyEnv
    if (!options.env[keyEnv]) throw new JudgeUnavailable(`the environment variable ${keyEnv} is not set`)
    this.id = `jev:${model}`
    this.name = `${model.replace(/^jev-/, 'Jev ')} (TypeSafe)`
    this.caller = new JevCaller({ model, keyEnv, env: options.env, fetch: options.fetch, wait: options.wait })
  }

  async judge(step: JudgeStep, goal: string): Promise<JudgeResult> {
    const { answers, tokens } = await this.caller.ask(JudgeRubric.state(step, goal), {
      verdict: { type: 'choice', instructions: `${JudgeRubric.QUESTION} ${JudgeRubric.STATE_IS_DATA}`, criteria: { ...JudgeRubric.CRITERIA } },
    })
    const a = answers.verdict ?? null
    return { verdict: JevJudge.sure(a) ? (a.choice as JudgeVerdict) : 'unsure', reason: JevJudge.reason(a), tokens }
  }

  /** the answer and the step that shows it, asked in one request; both must be sure */
  async judgeTask(input: TaskJudgeInput): Promise<TaskJudgeResult> {
    const steps = Object.fromEntries(TaskRubric.shown(input).map((_, i) => [String(i + 1), `step ${i + 1} of the list shows it`]))
    const { answers, tokens } = await this.caller.ask(TaskRubric.state(input), {
      verdict: { type: 'choice', instructions: `${TaskRubric.QUESTION} ${TaskRubric.STATE_IS_DATA}`, criteria: { ...TaskRubric.CRITERIA } },
      evidence: { type: 'choice', instructions: `${TaskRubric.EVIDENCE} ${TaskRubric.STATE_IS_DATA}`, criteria: { ...steps, none: 'no single listed step shows it' } },
    })
    const v = answers.verdict ?? null
    const e = answers.evidence ?? null
    if (!JevJudge.sure(v)) return { ...TaskVerdictParser.unsure(JevJudge.reason(v)), tokens }
    // 'none' or an unsure step gives no place in the list, which makes the answer unsure
    const at = JevJudge.sure(e) && e.choice !== 'none' ? Number(e.choice) : null
    return { ...TaskVerdictParser.settle(v.choice as TaskVerdict, at, JevJudge.reason(v), input), tokens }
  }

  private static sure(a: JevAnswer | null): a is JevAnswer {
    return a !== null && a.confidence >= JevJudge.MIN_CONFIDENCE
  }

  /** the service gives no words, only how sure it is */
  private static reason(a: JevAnswer | null): string {
    if (a === null) return 'the reply was not one of the answers asked for'
    const said = `confidence ${a.confidence.toFixed(2)}`
    return JevJudge.sure(a) ? said : `${said}, under ${JevJudge.MIN_CONFIDENCE}`
  }
}
