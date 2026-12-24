import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { NextLink } from '../ui/next-link'
import { AnswerHead } from '../ui/templates/answer-head'
import { FlowText } from '../words/flow-words'
import { HARNESS_PROCESS_WORDS as W } from '../words/harness-process-words'
import { HARNESS_WORDS } from '../words/harness-words'
import { WorkFlowModel, type WorkFlowData } from '../work-flow-model'
import { WorkFlowPage } from '../work-flow-page'
import type { HarnessFix } from './harness-data'
import { HarnessFrame, type SoonPage } from './harness-frame'
import { ProcessCompare, type AlignedProcess } from './process-compare'

/** in the Flow map's units: its whole width, where one loop line and its count end, the room each further line takes, and how many it draws */
const MAP_WIDTH = 840
const FIRST_LINE_END = 664
const LINE_GAP = 42
const MAX_LOOP_LINES = 6

/** Harness · How it works now (H4): the Flow map of the bare agent and of today's harness, side by side. */
export class HarnessProcessPage {
  private static readonly SOON: SoonPage = {
    question: W.question,
    body: W.soonBody,
    has: (d) => Boolean(d.processBefore && d.processAfter),
  }

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessFrame.open(host, ctx, HarnessProcessPage.SOON)
    if (view === null) return
    const d = view.data
    const aligned = ProcessCompare.align(
      WorkFlowModel.build(d.processBefore!.events, DEFAULT_CONFIG),
      WorkFlowModel.build(d.processAfter!.events, DEFAULT_CONFIG))
    const last = d.rounds.length > 0 ? d.rounds[d.rounds.length - 1].round : null
    const { more: _more, ...query } = ctx.route.query ?? {}
    const page = Dom.el('div', { class: 'tm-hp tm-locked' }, ...AnswerHead.render({
      question: W.question,
      answer: HarnessProcessPage.headline(aligned),
      numbers: [],
      more: {
        id: 'method',
        title: W.howTitle,
        body: () => Dom.el('div', {},
          ...(view.example ? [Dom.el('p', {}, HARNESS_WORDS.soon)] : []),
          Dom.el('p', {}, W.sub(d.baseline?.label ?? W.bareAgent)),
          HarnessProcessPage.table(aligned),
          NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'mistakes', undefined, query)))),
      },
    }))
    const zoom = HarnessProcessPage.zoom([aligned.before, aligned.after])
    page.appendChild(Dom.el('div', { class: 'tm-hp-cols tm-scroll-own' },
      HarnessProcessPage.column(W.beforeTitle, aligned.before, ctx, zoom, 'before'),
      HarnessProcessPage.column(last === null ? W.todayTitle : W.afterTitle(last), aligned.after, ctx, zoom, 'after', d.fixes, aligned)))
    host.appendChild(page)
  }

  /** how much larger both maps are drawn, in percent: the empty room right of the last loop line is cut off */
  private static zoom(maps: WorkFlowData[]): number {
    const lines = Math.min(MAX_LOOP_LINES, Math.max(...maps.map((m) => m.edges.filter(WorkFlowModel.wentBack).length)))
    return Math.round((MAP_WIDTH / (FIRST_LINE_END + Math.max(0, lines - 1) * LINE_GAP)) * 1000) / 10
  }

  private static headline(a: AlignedProcess): string {
    const { before, after } = a.loopShare
    if (before === null || after === null || !a.before.loopBand) return W.fallbackHeadline
    return W.headline(a.before.loopBand.label, before, after)
  }

  private static column(title: string, data: WorkFlowData, ctx: PageContext, zoom: number, side: 'before' | 'after', fixes: HarnessFix[] = [], a?: AlignedProcess): HTMLElement {
    const diagram = WorkFlowPage.renderDiagram(data, 'loops', null, ctx, data.loopBand ? FlowText.loopBandShare(data.loopBand.sharePct) : undefined)
    const col = Dom.el('section', { class: `tm-hp-col ${side}` },
      Dom.el('h3', { class: 'tm-hp-title' }, title),
      Dom.el('div', { class: 'tm-hp-diagram', style: `--tm-hp-zoom: ${zoom}%` }, diagram))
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
