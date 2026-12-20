import { ActivityMapper } from '../../../hooks/process/activity-map'
import { CostReport, type CostDimension, type CostRow } from '../../../hooks/process/analysis/cost'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { PageContext } from './page-registry'
import { COMPARE_WORDS } from './words/compare-words'

/** Compare → Cost (Penpot board 21): usage breakdown across 4 dimensions, longest first. */
export class CompareCostPage {
  private static readonly dims = new WeakMap<object, CostDimension>()

  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    if (ctx.events.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, COMPARE_WORDS.emptyFilters))
      return
    }

    const activeDim = CompareCostPage.dims.get(ctx.state) ?? 'activity'
    const mapper = new ActivityMapper(ctx.data.config.mapping)
    const rows = CostReport.by(ctx.events, activeDim, mapper)
      .sort((a, b) => b.ms - a.ms || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    const totalMs = rows.reduce((sum, r) => sum + r.ms, 0)

    const root = Dom.el('section', { class: 'tm-compare-cost' })
    host.appendChild(root)

    root.appendChild(Dom.el('h2', { class: 'tm-page-h', style: 'font-size:17px;' }, COMPARE_WORDS.cost.headline))
    root.appendChild(Dom.el('p', { class: 'tm-page-sub' }, COMPARE_WORDS.cost.subtitle))

    const chips = COMPARE_WORDS.cost.dimensions.map(([dim, label]) => {
      const active = dim === activeDim
      const btn = Dom.el('button', {
        type: 'button',
        class: active ? 'tm-btn-subtle active' : 'tm-btn-subtle',
        'data-control': `cost:${dim}`,
        'aria-pressed': String(active),
        ...(active ? { style: 'background:var(--accent);color:var(--page);border-color:var(--accent);' } : {}),
      }, label)
      btn.addEventListener('click', () => {
        CompareCostPage.dims.set(ctx.state, dim)
        CompareCostPage.render(host, ctx)
      })
      return btn
    })
    root.appendChild(Dom.el('div', { class: 'tm-pill-row' }, ...chips))

    const dimHeader = COMPARE_WORDS.cost.dimensions.find(([d]) => d === activeDim)![2]
    const head = [dimHeader, ...COMPARE_WORDS.cost.headers]
    const body = rows.map((r) => CompareCostPage.row(r, activeDim, totalMs))

    root.appendChild(Dom.el('div', { style: 'overflow-x:auto;' },
      Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...head.map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...body))))
  }

  private static row(r: CostRow, dim: CostDimension, totalMs: number): HTMLElement {
    const share = totalMs === 0 ? 0 : Math.round((r.ms / totalMs) * 100)
    const label = dim === 'activity' ? CompareCostPage.activityLabel(r.key) : r.key
    const barFill = Dom.el('span', {
      style: `display:inline-block;height:10px;width:${Math.max(0, share)}%;background:var(--bar-a, #cdbfa3);border-radius:2px;`,
    })
    const shareCell = Dom.el('td', { style: 'min-width:180px;' },
      Dom.el('div', { style: 'display:flex;align-items:center;gap:10px;' },
        Dom.el('span', { style: 'display:block;flex:1 1 auto;max-width:360px;height:10px;' }, barFill),
        Dom.el('span', { class: 'tm-muted tm-mono', style: 'font-size:12px;white-space:nowrap;' }, `${share}%`)))

    return Dom.el('tr', { 'data-ms': String(r.ms), 'data-share': String(share) },
      Dom.el('td', { style: 'font-weight:600;' }, label),
      Dom.el('td', { class: 'tm-mono' }, String(r.calls)),
      Dom.el('td', { class: 'tm-mono' }, Format.count(r.output)),
      Dom.el('td', { class: 'tm-mono' }, Format.duration(r.ms)),
      shareCell)
  }

  private static activityLabel(key: string): string {
    const waiting = COMPARE_WORDS.cost.waitingLabels[key]
    if (waiting) return waiting
    const [group, step] = key.split('/')
    return step === undefined || step.toLowerCase() === group.toLowerCase() ? group : `${group}: ${step}`
  }
}
