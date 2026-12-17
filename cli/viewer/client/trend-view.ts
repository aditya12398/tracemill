import { MistakeTrend, type Trend, type TrendRow } from '../../../hooks/process/analysis/mistake-trend'
import { TaskProfiler, type TaskProfile } from '../../../hooks/process/analysis/task-profiler'
import { Dom } from './dom'
import type { ViewerData } from './graph-view'

const TITLE = 'Are mistakes going down?'
const NAMES: Record<TrendRow['measure'], string> = { corrections: 'Corrections', loops: 'Loops', rework: 'Rework' }
const COLOUR: Record<TrendRow['change'], string> = { up: 'var(--fail)', down: 'var(--success)', same: 'var(--muted)' }

/** Are the mistakes going down? The oldest half of the tasks against the newer half, on the Overview. */
export class TrendView {
  static section(data: ViewerData): HTMLElement | null {
    const profiles = TrendView.profiles(data)
    if (profiles.length === 0) return null
    const tooFew = data.config.thresholds.tooFew
    const trend = MistakeTrend.of(profiles, tooFew)
    const children: HTMLElement[] = [
      Dom.el('h3', { class: 'trend-title' }, TITLE),
      Dom.el('p', { class: 'trend-note muted-note' }, `Earlier ${trend.earlierTasks} tasks against the ${trend.laterTasks} after them, oldest first. A small sample: read it as a hint, not proof.`),
      ...TrendView.body(trend, tooFew),
    ]
    const classes = MistakeTrend.byClass(profiles, tooFew)
    if (classes.length > 0) {
      children.push(Dom.el('details', { class: 'trend-types' },
        Dom.el('summary', {}, 'By problem type'),
        ...classes.flatMap(({ problem_class, trend: t }) => [Dom.el('p', { class: 'trend-class' }, problem_class), TrendView.table(t.rows ?? [], 'trend-table trend-class-table')])))
    }
    return Dom.el('div', { class: 'trend' }, ...children)
  }

  /** every task of the sessions in view */
  private static profiles(data: ViewerData): TaskProfile[] {
    const sessions = new Set(data.events.map((e) => e.session_id))
    return (data.profiles ?? TaskProfiler.of(data.log ?? data.events, data.config)).filter((p) => sessions.has(p.session_id))
  }

  private static body(trend: Trend, tooFew: number): HTMLElement[] {
    if (trend.rows === null) return [Dom.el('p', { class: 'trend-empty muted-note' }, `Too few tasks to say: each half needs ${tooFew}.`)]
    return [TrendView.table(trend.rows, 'trend-table')]
  }

  private static table(rows: TrendRow[], className: string): HTMLElement {
    const head = ['Per task', 'Earlier', 'Later', 'Change'].map((h) => Dom.el('th', {}, h))
    return Dom.el('table', { class: className },
      Dom.el('thead', {}, Dom.el('tr', {}, ...head)),
      Dom.el('tbody', {}, ...rows.map((r) => Dom.el('tr', { class: 'trend-row' },
        Dom.el('td', { class: 'trend-name' }, NAMES[r.measure]),
        Dom.el('td', { class: 'num' }, r.earlierPerTask.toFixed(2)),
        Dom.el('td', { class: 'num' }, r.laterPerTask.toFixed(2)),
        Dom.el('td', { class: 'trend-change', style: `color: ${COLOUR[r.change]}` }, MistakeTrend.words(r))))))
  }
}
