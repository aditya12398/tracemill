import type { ProcessEvent } from '../../../../hooks/process/event'
import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import { CostModel } from '../cost-model'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { COST_WORDS } from '../words/cost-words'
import { CostFormat } from './cost-format'

const W = COST_WORDS.breakdown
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

  /** the costliest steps of the tasks the report lists as expensive, all their steps and not only the ones named as evidence; only those in the range shown */
  private static costly(ctx: PageContext): HTMLElement[] {
    const listed = new Set(ctx.data.spend?.items.map((i) => `${i.sessionId}\n${i.taskId}`))
    const here = ctx.events.filter((e) => listed.has(`${e.session_id}\n${e.task_id}`) && (e.event_type === 'tool_call' || e.event_type === 'model_turn'))
    const measured = here.filter((e) => e.tokens.output > 0)
    // tokens say what a step cost; only a task with none logged falls back to its longest steps
    const steps = (measured.length > 0 ? measured : here).sort((a, b) => b.tokens.output - a.tokens.output || b.duration_ms - a.duration_ms).slice(0, TOP_STEPS)
    if (steps.length === 0) return []
    return [
      Dom.el('h3', {}, W.costly),
      Dom.el('ul', {}, ...steps.map((e) => Dom.el('li', { class: 'tm-wrap' },
        Dom.el('a', { href: ReportRouter.link('work', 'event', e.id) }, `${Format.dayTime(e.ts)}, ${CostBreakdown.name(e)}`),
        `: ${e.tokens.output > 0 ? W.output(Format.count(e.tokens.output)) : W.tokensMissing}`))),
      Dom.el('p', {}, Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'evidence', undefined, { tag: 'high_cost' }) }, W.openFindings)),
    ]
  }

  private static name(e: ProcessEvent): string {
    if (e.event_type === 'model_turn') return W.reply
    return e.file_paths[0] ?? ([e.command_head, e.command_sub].filter(Boolean).join(' ') || e.raw_tool || e.event_type)
  }
}
