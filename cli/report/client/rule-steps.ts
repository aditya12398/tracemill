import type { Flag } from '../../../hooks/process/analysis/flags'
import { RuleEffect, type AppliedRule, type Effect } from '../../../hooks/process/analysis/rule-effect'
import type { ProcessEvent } from '../../../hooks/process/event'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import type { FailureModeSummary } from '../report-data'

/**
 * Whether an applied rule helped with one mistake. It counts that mistake's steps per 100 tasks, before the rule and since.
 * Mistakes and Score both read it here, so one rule never gets two answers.
 */
export class RuleSteps {
  /** 'unmeasured' when the rule does not aim at this mistake, or the data does not say which steps it flagged */
  static of(rule: AppliedRule, mistake: Pick<FailureModeSummary, 'id' | 'stepIds'>, events: ProcessEvent[]): Effect {
    const kind = rule.kinds.find((k) => k === mistake.id)
    const countable = kind !== undefined && mistake.stepIds !== undefined
    // each step once: a failed call and its logged error are one step
    const steps = countable ? [...new Set(mistake.stepIds!.map(FailureEcho.callId))] : []
    const flags = steps.map((id): Flag => ({ id: `${kind}:${id}`, kind: kind!, trace_id: '', label: '', evidence: [id], at: 0, measure: 1, unit: 'count' }))
    // a rule may aim at several mistakes: count this one only
    return { ...RuleEffect.of({ ...rule, kinds: countable ? [kind!] : [] }, flags, events), rule }
  }
}
