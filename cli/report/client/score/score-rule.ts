import { ENOUGH_TASKS, RuleEffect, type AppliedRule } from '../../../../hooks/process/analysis/rule-effect'
import type { Flag } from '../../../../hooks/process/analysis/flags'
import { FailureEcho } from '../../../../hooks/process/failure-echo'
import { Dom } from '../../../viewer/client/dom'
import type { ReportData } from '../../report-data'
import { MISTAKE_WORDS } from '../words/mistake-words'
import { SCORE_PAGE_WORDS as W } from '../words/score-words'
import { ScoreWeeks } from './score-weeks'

/** The newest applied rule: what it aimed at, how often that turned up before and since, and the score on each side. */
export class ScoreRule {
  static newest(data: ReportData): AppliedRule | null {
    return [...(data.applied ?? [])].sort((a, b) => b.ts - a.ts)[0] ?? null
  }

  static render(data: ReportData, rule: AppliedRule): HTMLElement {
    const modes = data.failureModes.filter((m) => (rule.kinds as string[]).includes(m.id))
    const wrap = Dom.el('section', { class: 'tm-rule' },
      Dom.el('h3', { class: 'tm-rule-text' }, W.quoted(rule.text)),
      Dom.el('p', { class: 'tm-muted' }, W.ruleAim(ScoreWeeks.date(rule.ts), modes.map(W.modeName))))

    // one finding per flagged step, so that the rule's effect is counted on the same steps as the page
    const flags = rule.kinds.flatMap((kind) => (modes.find((m) => m.id === kind)?.stepIds ?? []).map((id): Flag => (
      { id: `${kind}:${id}`, kind, trace_id: '', label: '', evidence: [FailureEcho.callId(id)], at: 0, measure: 1, unit: 'count' })))
    const { before, after, verdict } = RuleEffect.of(rule, flags, data.events)
    if (verdict === 'unmeasured' || modes.length === 0) {
      wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, MISTAKE_WORDS.uncountable))
    } else if (verdict === 'few') {
      wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, MISTAKE_WORDS.fewTasks(before.tasks, after.tasks, ENOUGH_TASKS)))
    } else {
      const redone = modes.length === 1 && modes[0]!.id === 'rework'
      const hint = W.hints.rate(redone)
      wrap.appendChild(Dom.el('div', { class: 'tm-rule-rate', tabindex: '0', title: hint },
        Dom.el('span', { class: 'tm-rule-num' }, `${RuleEffect.rate(before)} → ${RuleEffect.rate(after)}`),
        Dom.el('span', {},
          Dom.el('span', {}, W.rateUnit(redone)),
          Dom.el('span', { class: 'tm-muted' }, W.rateBase(before.tasks, after.tasks)))))
      if (data.truncated) wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, W.recentOnly))
    }

    const scored = data.scoreExtras?.rules.find((r) => r.id === rule.id)
    if (scored?.before && scored.after) {
      wrap.appendChild(Dom.el('p', { class: 'tm-rule-score', tabindex: '0', title: W.hints.stretch(scored.before.tasks, scored.after.tasks) },
        W.scoreAround(scored.before.score.toFixed(1), scored.after.score.toFixed(1))))
      wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, W.notCause))
    }
    return wrap
  }
}
