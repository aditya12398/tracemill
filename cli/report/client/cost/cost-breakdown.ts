import type { ProcessEvent } from '../../../../hooks/process/event'
import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import { CostModel } from '../cost-model'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { COST_WORDS } from '../words/cost-words'
import { CostFormat } from './cost-format'

const W = COST_WORDS.breakdown
const COSTLY_MODE = 'cost'
const TOP_STEPS = 3
const UNNAMED_MODELS = new Set(['unknown', '<synthetic>'])

/** Cost's side panel: output tokens by agent and by model, and the steps that cost the most. */
export class CostBreakdown {
  static render(ctx: PageContext): HTMLElement {
    return Dom.el('div', { class: 'tm-cost-split' },
      ...CostBreakdown.split(ctx, 'agent', W.agents, (name) => (name === 'main' ? W.mainAgent : name)),
      ...CostBreakdown.split(ctx, 'model', W.models, (name) => (UNNAMED_MODELS.has(name) ? W.unrecorded : name)),
      ...CostBreakdown.costly(ctx))
  }

  private static split(ctx: PageContext, by: 'agent' | 'model', title: string, label: (name: string) => string): HTMLElement[] {
    const rows = CostModel.activities(ctx.events, 'output', by, ctx.data.config).filter((r) => r.output > 0)
    if (rows.length === 0) return [Dom.el('h3', {}, title), Dom.el('p', {}, W.notMeasured)]
    const total = rows.reduce((sum, r) => sum + r.output, 0)
    return [
      Dom.el('h3', {}, title),
      Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...W.headers(title).map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...rows.map((r) => Dom.el('tr', { class: 'tm-cost-split-row' },
          Dom.el('td', { class: 'tm-wrap' }, label(r.name)),
          Dom.el('td', { class: 'tm-mono' }, Format.count(r.output)),
          Dom.el('td', { class: 'tm-mono' }, CostFormat.pct(r.output, total)))))),
    ]
  }

  private static costly(ctx: PageContext): HTMLElement[] {
    const mode = ctx.data.failureModes.find((m) => m.id === COSTLY_MODE)
    if (!mode) return []
    const byId = new Map(ctx.events.map((e): [string, ProcessEvent] => [e.id, e]))
    // only steps in the range shown
    const steps = mode.sampleEvents.filter((s) => byId.has(s.id)).slice(0, TOP_STEPS)
    if (steps.length === 0) return []
    return [
      Dom.el('h3', {}, W.costly),
      Dom.el('ul', {}, ...steps.map((s) => {
        const output = byId.get(s.id)!.tokens.output
        return Dom.el('li', { class: 'tm-wrap' }, `${s.target || s.tool}: ${output > 0 ? W.output(Format.count(output)) : W.tokensMissing}`)
      })),
      Dom.el('p', {}, Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'mistakes', COSTLY_MODE) }, W.openStory)),
    ]
  }
}
