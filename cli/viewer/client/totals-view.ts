import { Dom } from './dom'
import { Format } from './format'
import { GraphView, type ViewerData } from './graph-view'
import type { ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { CostReport, type CostDimension, type CostRow } from '../../../hooks/process/analysis/cost'

const BY: [CostDimension, string, string][] = [
  ['activity', 'By activity', 'Activity'],
  ['stage', 'By stage', 'Stage'],
  ['agent_type', 'By agent type', 'Agent type'],
  ['model', 'By model', 'Model'],
]
/** the time on these is the wait for the person, which their names do not say */
const WAITING: Record<string, string> = { 'Prompt/prompt': 'Waiting for your prompt', 'Ask user/decision': 'Waiting for your answer' }

/** Where the calls, tokens and time went, one breakdown at a time, longest first. */
export class TotalsView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const by = this.state.totalsBy
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    const rows = CostReport.by(events, by, new ActivityMapper(this.data.config.mapping)).sort((a, b) => b.ms - a.ms)
    const all = rows.reduce((n, r) => n + r.ms, 0)
    const chip = ([dim, label]: [CostDimension, string, string]): HTMLElement => {
      const el = Dom.el('button', { type: 'button', class: dim === by ? 'chip on' : 'chip', 'data-control': `totals:${dim}`, 'aria-pressed': String(dim === by) }, label)
      el.addEventListener('click', () => {
        this.state.totalsBy = dim
        this.render(into)
      })
      return el
    }
    const head = [BY.find(([d]) => d === by)![2], 'Calls', 'Output tokens', 'Time', 'Share of time']
    into.appendChild(Dom.el('section', { class: 'totals' },
      Dom.el('p', { class: 'headline' }, 'Where the calls, tokens and time went'),
      Dom.el('p', { class: 'muted-note' }, 'Totals for the sessions and filters chosen above. Longest first.'),
      Dom.el('div', { class: 'path-choice' }, ...BY.map(chip)),
      Dom.el('div', { class: 'total-head' }, ...head.map((h) => Dom.el('span', {}, h))),
      ...rows.map((r) => TotalsView.row(r, by, all))))
  }

  private static row(r: CostRow, by: CostDimension, all: number): HTMLElement {
    const share = all === 0 ? 0 : (r.ms / all) * 100
    return Dom.el('div', { class: 'total-row', 'data-ms': String(r.ms) },
      Dom.el('span', { class: 'total-name' }, by === 'activity' ? TotalsView.activity(r.key) : r.key),
      Dom.el('span', { class: 'num' }, String(r.calls)),
      Dom.el('span', { class: 'num' }, Format.count(r.output)),
      Dom.el('span', { class: 'num' }, GraphView.duration(r.ms)),
      Dom.el('span', { class: 'total-track' },
        Dom.el('span', { class: 'total-bar', style: `width: ${share * 0.8}%` }),
        Dom.el('span', { class: 'total-share' }, `${Math.round(share)}%`)))
  }

  /** "Think/think" is said once; "Git/push" keeps both halves */
  private static activity(key: string): string {
    if (WAITING[key]) return WAITING[key]
    const [group, step] = key.split('/')
    return step === undefined || step.toLowerCase() === group.toLowerCase() ? group : `${group}: ${step}`
  }
}
