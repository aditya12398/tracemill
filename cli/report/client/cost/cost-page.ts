import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { EmptyState } from '../ui/empty-state'
import { AnswerHead } from '../ui/templates/answer-head'
import { COST_WORDS as W, type CostPicks, type CostView } from '../words/cost-words'
import { CostBreakdown } from './cost-breakdown'
import { CostFlows, type CostFlowSet } from './cost-flows'
import { CostPick } from './cost-pick'
import { CostSummary } from './cost-summary'
import { SankeyChart } from './sankey-chart'

/** Work › Cost: where the output tokens and the active time went, as flows you can pick through. Route `#work/cost?view=tokens|time`. */
export class CostPage {
  /** the picks live with the report state, one set per view, so a re-render keeps them */
  private static readonly picks = new WeakMap<object, Record<CostView, CostPicks>>()

  /** `focus` names the node to give the keyboard focus back to after a redraw */
  static render(host: HTMLElement, ctx: PageContext, focus?: string): void {
    Dom.clear(host)
    const view: CostView = ctx.route.query?.view === 'time' ? 'time' : 'tokens'
    const root = Dom.el('section', { class: 'tm-cost' })
    host.appendChild(root)
    const set = view === 'tokens' ? CostFlows.tokens(ctx.events, ctx.data.config) : CostFlows.time(ctx.events, ctx.data.config)
    if (!(set.total > 0)) {
      root.appendChild(CostPage.viewSwitch(view))
      root.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody(view) }))
      return
    }
    const stored = CostPage.picks.get(ctx.state) ?? { tokens: CostPick.none(), time: CostPick.none() }
    CostPage.picks.set(ctx.state, stored)
    const pick = new CostPick(set, CostPage.valid(set, stored[view]))
    const text = CostSummary.of(pick)
    const repick = (next: CostPicks, focusOn: string): void => {
      stored[view] = next
      CostPage.render(host, ctx, focusOn)
    }
    const buttons = new Map<string, HTMLElement>()
    const chart = SankeyChart.render(pick, {
      pick: (col, id) => repick(CostPick.toggle(pick.picks, col, id), `${col}:${id}`),
      // the button goes with the picks, so the focus moves to the first node
      showAll: () => repick(CostPick.none(), `0:${set.columns[0][0]!.id}`),
      button: (key, element) => { buttons.set(key, element) },
      seeLink: (col, id) => CostPage.seeLink(pick, col, id),
    })
    const note = Dom.el('p', { class: 'tm-cost-note' },
      Dom.el('span', { class: `tm-tone-dot ${text.note.named ? 'bad' : 'muted'}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-wrap' }, text.note.text))
    const parts = AnswerHead.render({ question: text.question, answer: text.answer, numbers: text.numbers, hero: Dom.el('div', {}, chart, note),
      more: { id: 'breakdown', title: W.breakdown.title, body: () => CostBreakdown.render(ctx) } })
    parts[0]!.appendChild(CostPage.viewSwitch(view))
    for (const part of parts) root.appendChild(part)
    if (focus !== undefined) buttons.get(focus)?.focus?.()
  }

  /** Tokens | Time, as links: the view is part of the route */
  private static viewSwitch(view: CostView): HTMLElement {
    return Dom.el('nav', { class: 'tm-cost-views', 'aria-label': W.switchLabel },
      ...W.views.map(([id, label]) => Dom.el('a', {
        class: id === view ? 'tm-cost-view active' : 'tm-cost-view',
        href: ReportRouter.link('work', 'cost', undefined, { view: id }),
        'data-control': `cost-view:${id}`,
        'aria-current': String(id === view),
      }, label)))
  }

  /** a stored pick that names a node this data has not got is dropped */
  private static valid(set: CostFlowSet, picks: CostPicks): CostPicks {
    return picks.map((p, col) => (p !== null && set.columns[col]!.some((n) => n.id === p) ? p : null)) as CostPicks
  }

  /** Work › Tasks, filtered to the node's tasks within the pick: one event of each task */
  private static seeLink(pick: CostPick, col: number, id: string): string | null {
    const ids = pick.tasks(col, id).map((t) => t.task.firstEventId).filter(Boolean)
    return ids.length ? ReportRouter.link('work', 'tasks', undefined, { ids: ids.join(',') }) : null
  }
}
