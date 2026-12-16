import { Dom } from './dom'
import { GraphView, type ViewerData } from './graph-view'
import type { ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { CostReport, type CostDimension, type CostRow } from '../../../hooks/process/analysis/cost'

const TABLES: [CostDimension, string][] = [
  ['activity', 'By activity'],
  ['agent_type', 'By agent type'],
  ['model', 'By model'],
  ['stage', 'By stage'],
]

export class CostView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    const mapper = new ActivityMapper(this.data.config.mapping)
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    for (const [dim, title] of TABLES) into.appendChild(CostView.table(title, CostReport.by(events, dim, mapper)))
  }

  private static table(title: string, rows: CostRow[]): HTMLElement {
    const node = Dom.el('section', { class: 'section' }, Dom.el('h2', {}, title))
    node.appendChild(Dom.el('div', { class: 'cost-row cost-head' }, Dom.el('span', {}, 'Name'), Dom.el('span', { class: 'num' }, 'Calls'), Dom.el('span', { class: 'num' }, 'Output tokens'), Dom.el('span', { class: 'num' }, 'Time')))
    for (const r of rows) {
      node.appendChild(Dom.el('div', { class: 'cost-row' }, Dom.el('span', {}, r.key), Dom.el('span', { class: 'num' }, String(r.calls)), Dom.el('span', { class: 'num' }, String(r.output)), Dom.el('span', { class: 'num' }, GraphView.duration(r.ms))))
    }
    return node
  }
}
