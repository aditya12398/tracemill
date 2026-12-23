import type { RuleResult } from '../../../hooks/process/conformance/conformance'
import { ChecksView } from '../../viewer/client/checks-view'
import { Dom } from '../../viewer/client/dom'
import { EvidenceModel, type EvidenceItem } from './evidence-model'
import { FactsView } from './facts-view'
import type { PageContext } from './page-registry'
import { ProblemsFindingsPage } from './problems-findings-page'
import { ProblemsRulesPage } from './problems-rules-page'
import { ReportRouter } from './report-router'
import { EVIDENCE_V093_WORDS } from './words/evidence-v093-words'
import { PROBLEMS_WORDS } from './words/problems-words'

const W = EVIDENCE_V093_WORDS
const OLD = PROBLEMS_WORDS.findings
const EVENTS_SHOWN = 5

/** What the Evidence page keeps in the side panel: the old Findings and Rules pages' detail, notes and guards. */
export class EvidencePanels {
  /** one finding: what would help, what it is, how it was computed and the events behind it */
  static finding(ctx: PageContext, item: EvidenceItem, help: string | undefined): HTMLElement {
    const events = new Map(ctx.events.map((e) => [e.id, e]))
    const section = (title: string, text: string): HTMLElement[] => [Dom.el('h3', {}, title), Dom.el('p', {}, text)]
    const list = item.eventIds.slice(0, EVENTS_SHOWN).map((id) => {
      const e = events.get(id)
      const status = e?.outcome?.status ?? 'unknown'
      return Dom.el('a', { class: 'tm-pop-link', href: ReportRouter.link('work', 'event', id) },
        Dom.el('span', { class: 'tm-mono tm-muted' }, W.date(e?.ts ?? item.time)),
        Dom.el('strong', {}, e?.raw_tool || item.tool),
        Dom.el('span', { class: 'tm-mono' }, e?.command_head || e?.file_paths[0] || item.target),
        Dom.el('span', { class: status === 'ok' ? 'tm-good' : status === 'fail' ? 'tm-bad' : 'tm-muted' }, status))
    })
    const ids = item.eventIds.slice(0, EVENTS_SHOWN)
    return Dom.el('div', { class: 'tm-evd-how' },
      ...(help ? section(W.paneHelp, help) : []),
      ...section(W.whatItIs, item.what),
      ...section(W.howComputed, item.how),
      Dom.el('h3', {}, W.eventsBehind),
      Dom.el('div', { class: 'tm-finding-events' }, ...list),
      Dom.el('p', {}, Dom.el('a', {
        class: 'tm-btn-link',
        href: ReportRouter.link('work', 'tasks', undefined, ids.length > 0 ? { ids: ids.join(',') } : undefined),
      }, W.openInTasks)))
  }

  /** the method: what was counted, what each rule checks, the guards and what has no steps behind it */
  static rules(ctx: PageContext, items: EvidenceItem[], checks: Map<string, string>, rules: RuleResult[]): HTMLElement {
    const guards = Dom.el('div', {})
    ProblemsRulesPage.renderGuards(guards, ctx)
    return Dom.el('div', { class: 'tm-evd-how' },
      Dom.el('p', {}, W.footnote),
      ...EvidencePanels.counts(ctx, items),
      Dom.el('h3', {}, W.howFindings),
      ...[...checks].map(([ruleId, name]) => Dom.el('p', {}, Dom.el('strong', {}, `${name}. `), EvidenceModel.checks(ruleId) ?? '')),
      ...[...Object.entries(OLD.kindMeanings).filter(([k]) => k !== 'all').map(([, text]) => text), OLD.offTrackMeaning, OLD.retryNote]
        .map((text) => Dom.el('p', { class: 'tm-muted' }, text)),
      Dom.el('p', {}, ChecksView.sentence(rules)),
      Dom.el('p', { class: 'tm-muted' }, PROBLEMS_WORDS.rules.footer),
      Dom.el('h3', {}, PROBLEMS_WORDS.rules.guardsTitle),
      Dom.el('p', { class: 'tm-muted' }, PROBLEMS_WORDS.rules.guardsSub),
      guards,
      ProblemsFindingsPage.renderAudit(ctx.data.evidenceAudit))
  }

  private static counts(ctx: PageContext, items: EvidenceItem[]): HTMLElement[] {
    const blocked = items.filter((i) => i.label === '')
    const of = (kind: string): number => items.filter((i) => i.kind === kind).length
    const failed = FactsView.of(ctx).get('calls.failed')?.value ?? null
    // a finding can hold several steps; the mistakes pages count the steps, so say both, from the same failure-mode data
    const steps = (['rework', 'loop'] as const).flatMap((id) => {
      const mode = ctx.data.failureModes.find((m) => m.id === id)
      return mode === undefined || mode.count === 0 ? [] : [OLD.stepsOnCauses(OLD.kindNames[id], of(id), mode.count)]
    })
    const p = (text: string, cls = 'tm-muted'): HTMLElement => Dom.el('p', { class: cls }, text)
    return [
      p(W.blockedLine(blocked.length, of('permission_denial'), of('hook_block'), of('tool_error')), 'tm-evd-blocked'),
      ...(failed !== null && failed >= blocked.length ? [p(OLD.amongFailed(blocked.length, failed))] : []),
      p(OLD.sub),
      p(OLD.countLine(items.length, blocked.length, items.length - blocked.length)),
      ...(steps.length > 0 ? [p(steps.join(' '), 'tm-evd-counts')] : []),
    ]
  }
}
