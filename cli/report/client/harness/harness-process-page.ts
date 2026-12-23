import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { AnswerHeader } from '../ui/answer-header'
import { EmptyState } from '../ui/empty-state'
import { NextLink } from '../ui/next-link'
import { FlowText } from '../words/flow-words'
import { HARNESS_PROCESS_WORDS as W } from '../words/harness-process-words'
import { WorkFlowModel, type WorkFlowData } from '../work-flow-model'
import { WorkFlowPage } from '../work-flow-page'
import type { HarnessFix } from './harness-data'
import { HarnessFrame } from './harness-frame'
import { ProcessCompare, type AlignedProcess } from './process-compare'

/** Harness · How it works now (H4): the Flow map of the bare agent and of today's harness, side by side. */
export class HarnessProcessPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessFrame.open(host, ctx)
    if (view === null) return
    const d = view.data
    if (!d.processBefore || !d.processAfter) {
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody }))
      host.appendChild(HarnessFrame.sampleLink(ctx))
      return
    }
    const aligned = ProcessCompare.align(
      WorkFlowModel.build(d.processBefore.events, DEFAULT_CONFIG),
      WorkFlowModel.build(d.processAfter.events, DEFAULT_CONFIG))
    const last = d.rounds.length > 0 ? d.rounds[d.rounds.length - 1].round : null
    const page = Dom.el('div', { class: 'tm-hp' })
    page.appendChild(AnswerHeader.render({
      question: W.question,
      headline: HarnessProcessPage.headline(aligned),
      sub: W.sub(d.baseline?.label ?? W.bareAgent),
    }))
    page.appendChild(Dom.el('div', { class: 'tm-hp-cols' },
      HarnessProcessPage.column(W.beforeTitle, aligned.before, ctx, 'before'),
      HarnessProcessPage.column(last === null ? W.todayTitle : W.afterTitle(last), aligned.after, ctx, 'after', d.fixes, aligned)))
    page.appendChild(HarnessProcessPage.table(aligned))
    page.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'mistakes', undefined, ctx.route.query))))
    host.appendChild(page)
  }

  private static headline(a: AlignedProcess): string {
    const { before, after } = a.loopShare
    if (before === null || after === null || !a.before.loopBand) return W.fallbackHeadline
    return W.headline(a.before.loopBand.label, before, after)
  }

  private static column(title: string, data: WorkFlowData, ctx: PageContext, side: 'before' | 'after', fixes: HarnessFix[] = [], a?: AlignedProcess): HTMLElement {
    const diagram = WorkFlowPage.renderDiagram(data, 'loops', null, ctx, data.loopBand ? FlowText.loopBandShare(data.loopBand.sharePct) : undefined)
    const col = Dom.el('section', { class: `tm-hp-col ${side}` },
      Dom.el('h3', { class: 'tm-hp-title' }, title),
      Dom.el('div', { class: 'tm-hp-diagram' }, diagram))
    if (a) {
      const code = ProcessCompare.codeSteps(fixes, data.steps.filter((s) => s.count > 0).map((s) => s.id))
      if (a.vanished.length > 0) {
        col.appendChild(Dom.el('div', { class: 'tm-hp-gone' },
          Dom.el('p', { class: 'tm-hp-sub' }, W.wentAway),
          Dom.el('ul', { class: 'tm-hp-list' }, ...a.vanished.map((v) =>
            Dom.el('li', {}, W.wentAwayLine(v.from, v.to, v.before, v.after))))))
      }
      if (code.length > 0) {
        col.appendChild(Dom.el('ul', { class: 'tm-hp-list tm-hp-code' }, ...code.map((s) =>
          Dom.el('li', {}, Dom.el('span', { class: 'tm-hp-dot', 'aria-hidden': 'true' }), W.codeNow(s)))))
      }
    }
    return col
  }

  private static table(a: AlignedProcess): HTMLElement {
    const rows = a.before.steps.map((b, i) => {
      const n = a.after.steps[i]
      return Dom.el('tr', {}, ...[b.id, String(b.count), String(n.count), String(b.loops), String(n.loops)]
        .map((t, j) => Dom.el(j === 0 ? 'th' : 'td', j === 0 ? { scope: 'row' } : {}, t)))
    })
    return Dom.el('details', { class: 'tm-hp-table' },
      Dom.el('summary', {}, W.tableSummary),
      Dom.el('table', {},
        Dom.el('thead', {}, Dom.el('tr', {}, ...W.tableHead.map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...rows)))
  }
}
