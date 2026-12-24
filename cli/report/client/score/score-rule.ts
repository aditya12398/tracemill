import { ENOUGH_TASKS, RuleEffect, type AppliedRule } from '../../../../hooks/process/analysis/rule-effect'
import { Dom } from '../../../viewer/client/dom'
import type { FailureModeSummary, ReportData } from '../../report-data'
import { RuleSteps } from '../rule-steps'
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

    if (modes.length === 0) wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, MISTAKE_WORDS.uncountable))
    const judged = modes.map((mode) => ScoreRule.effect(wrap, data, rule, mode, modes.length > 1)).includes(true)
    if (judged && data.truncated) wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, W.recentOnly))

    const scored = data.scoreExtras?.rules.find((r) => r.id === rule.id)
    if (scored?.before && scored.after) {
      wrap.appendChild(Dom.el('p', { class: 'tm-rule-score', tabindex: '0', title: W.hints.stretch(scored.before.tasks, scored.after.tasks) },
        W.scoreAround(scored.before.score.toFixed(1), scored.after.score.toFixed(1))))
    }
    if (judged || (scored?.before && scored.after)) wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, W.notCause))
    return wrap
  }

  /** the count for one mistake the rule aims at, the same one its story on Mistakes gives; true when there was enough to judge */
  private static effect(wrap: HTMLElement, data: ReportData, rule: AppliedRule, mode: FailureModeSummary, several: boolean): boolean {
    const { before, after, verdict } = RuleSteps.of(rule, mode, data.events)
    const named = (text: string): string => (several ? W.rateOf(W.modeName(mode), text) : text)
    if (verdict === 'few' || verdict === 'unmeasured') {
      const why = verdict === 'few' ? MISTAKE_WORDS.fewTasks(before.tasks, after.tasks, ENOUGH_TASKS) : MISTAKE_WORDS.uncountable
      wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, named(why)))
      return false
    }
    const redone = mode.id === 'rework'
    wrap.appendChild(Dom.el('div', { class: 'tm-rule-rate', tabindex: '0', title: W.hints.rate(redone) },
      Dom.el('span', { class: 'tm-rule-num' }, `${RuleEffect.rate(before)} → ${RuleEffect.rate(after)}`),
      Dom.el('span', {},
        Dom.el('span', {}, named(W.rateUnit(redone))),
        Dom.el('span', { class: 'tm-muted' }, W.rateBase(before.tasks, after.tasks)))))
    wrap.appendChild(Dom.el('p', {}, `${MISTAKE_WORDS.verdict[verdict]}.`))
    return true
  }
}
