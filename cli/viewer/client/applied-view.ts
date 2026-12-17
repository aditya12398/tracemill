import { Dom } from './dom'
import { FlagsView } from './flags-view'
import type { ViewerData } from './graph-view'
import { ENOUGH_TASKS, RuleEffect, type Effect, type Side } from '../../../hooks/process/analysis/rule-effect'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const VERDICT: Record<Effect['verdict'], string> = { fewer: 'Fewer findings', more: 'More findings', same: 'No change', few: 'Too few to judge', unmeasured: 'Not measured' }
const CAVEAT = 'Two periods differ in more than the rule, so read this as a hint, not proof.'

/** The guardrails already applied, each with how often its finding turned up before and since. */
export class AppliedView {
  /** judged on the whole log, whatever the page is filtered to */
  static effects(data: ViewerData): Effect[] {
    const rules = data.applied ?? []
    if (rules.length === 0) return []
    const log = data.log ?? data.events
    const flags = FlagsView.findings(log, data.config)
    return rules.map((r) => RuleEffect.of(r, flags, log))
  }

  static section(data: ViewerData): HTMLElement[] {
    const effects = AppliedView.effects(data)
    if (effects.length === 0) return []
    return [Dom.el('section', { class: 'applied' },
      Dom.el('h3', { class: 'muted' }, 'Applied'),
      ...effects.map((e) => AppliedView.row(e)),
      Dom.el('p', { class: 'muted-note' }, CAVEAT))]
  }

  static when(ts: number): string {
    const d = new Date(ts)
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  }

  static verdict(e: Effect): string {
    return VERDICT[e.verdict]
  }

  /** "24 per 100 tasks (10 in 42)" */
  static rate(s: Side): string {
    return `${RuleEffect.rate(s)} per 100 tasks (${s.findings} in ${s.tasks})`
  }

  private static row(e: Effect): HTMLElement {
    const most = Math.max(1, RuleEffect.rate(e.before), RuleEffect.rate(e.after))
    const bar = (label: string, side: Side, cls: string): HTMLElement => Dom.el('div', { class: 'effect-line' },
      Dom.el('span', {}, label),
      Dom.el('span', { class: 'effect-track' }, Dom.el('span', { class: `effect-bar ${cls}`, style: `width: ${(100 * RuleEffect.rate(side)) / most}%` })),
      Dom.el('span', { class: 'muted' }, AppliedView.rate(side)))
    const note = (text: string): HTMLElement[] => [Dom.el('p', { class: 'muted-note' }, text)]
    const shown = e.verdict === 'unmeasured'
      ? note('Tracemill cannot count this one yet.')
      : e.verdict === 'few'
        ? note(`${e.before.tasks} tasks before, ${e.after.tasks} since. A rate needs ${ENOUGH_TASKS} tasks on each side.`)
        : [bar('Before', e.before, 'was'), bar('After', e.after, 'now')]
    return Dom.el('div', { class: 'applied-rule' },
      Dom.el('div', { class: 'applied-say' },
        Dom.el('p', { class: 'proposal-say' }, e.rule.text),
        Dom.el('p', { class: 'muted-note' }, `Applied ${AppliedView.when(e.rule.ts)} to ${e.rule.target}`)),
      Dom.el('div', { class: 'applied-measure' }, ...shown),
      Dom.el('span', { class: `effect-verdict ${e.verdict}` }, AppliedView.verdict(e)))
  }
}
