import type { ProcessEvent } from '../../../../hooks/process/event'
import type { ProcessConfig } from '../../../../hooks/process/config'
import { TaskProfiler } from '../../../../hooks/process/analysis/task-profiler'
import { TaskTags } from '../../../../hooks/process/analysis/task-tags'
import { Dom } from '../../../viewer/client/dom'
import { BeforeAfterModel, type SideFigures } from '../before-after-model'
import { COMPARE_BOARD_WORDS as W, type CompareRowId } from '../words/compare-board-words'
import type { CompareRow } from './compare-rows'

export interface TaskPoint {
  name: string
  figures: SideFigures
}

export interface PaneSide {
  name: string
  tasks: TaskPoint[]
}

/** The right pane's first tab: one dot per task on each side for the picked row, the median as a tick. */
export class PerTaskPane {
  private static readonly WIDTH = 440
  private static readonly PLOT = 110
  private static readonly PAD = 16
  private static readonly R = 8
  private static readonly NAME_MAX = 60
  private static readonly VALUES: Partial<Record<CompareRowId, (f: SideFigures) => number>> = {
    time: (f) => f.activeMsPerTask,
    output: (f) => f.outputPerTask,
    loops: (f) => f.loopsPerTask,
    rework: (f) => f.reworkPerTask,
    steps: (f) => f.stepsPerTask,
  }

  /** each task of a side, measured on its own events by the same model as the side's average */
  static tasks(events: ProcessEvent[], config: ProcessConfig): TaskPoint[] {
    const byTask = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      if (e.task_id === '') continue
      const key = TaskTags.key(e)
      const list = byTask.get(key)
      if (list) list.push(e)
      else byTask.set(key, [e])
    }
    const names = new Map(TaskProfiler.of(events, config).map((p) => [p.key, p.request]))
    return [...byTask].map(([key, list]) => ({
      name: (names.get(key) || key).slice(0, PerTaskPane.NAME_MAX),
      figures: BeforeAfterModel.figures(list, config),
    }))
  }

  static render(row: CompareRow, a: PaneSide, b: PaneSide, format: (n: number) => string): HTMLElement {
    const root = Dom.el('div', { class: 'tm-cmp-pane' }, Dom.el('h3', { class: 'tm-cmp-pane-title' }, row.label))
    const value = PerTaskPane.VALUES[row.id]
    const unit = W.perTask.unit[row.id]
    if (!value || !unit || !a.tasks.length || !b.tasks.length) {
      root.appendChild(Dom.el('p', { class: 'tm-cmp-none' }, W.perTask.none[row.id] ?? W.perTask.noTasks))
      return root
    }
    root.appendChild(Dom.el('p', { class: 'tm-cmp-note' }, W.perTask.note))
    const valuesA = a.tasks.map((t) => value(t.figures))
    const valuesB = b.tasks.map((t) => value(t.figures))
    const top = [...valuesA, ...valuesB].reduce((m, v) => Math.max(m, v), 0)
    const domain = PerTaskPane.ceiling(top)
    for (const [side, values, cls, letter] of [[a, valuesA, 'a', 'A'], [b, valuesB, 'b', 'B']] as const) {
      root.appendChild(Dom.el('h4', { class: `tm-cmp-pane-side ${cls} tm-wrap` }, `${letter}  ${side.name}`))
      root.appendChild(PerTaskPane.strip(side, values, domain, cls, unit, format))
    }
    const midA = PerTaskPane.median(valuesA)
    const midB = PerTaskPane.median(valuesB)
    root.appendChild(Dom.el('p', { class: 'tm-cmp-reading' },
      `${W.perTask.middle(row.id, midA, midB, format(midA), format(midB))} ${W.perTask.averages(row.aText, row.bText)}`))
    return root
  }

  static median(values: number[]): number {
    const sorted = [...values].sort((x, y) => x - y)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
  }

  /** a round number a little above the largest value */
  private static ceiling(top: number): number {
    if (top <= 0) return 1
    const step = 10 ** Math.floor(Math.log10(top))
    return Math.ceil((top * 1.05) / step) * step
  }

  private static strip(side: PaneSide, values: number[], domain: number, cls: string, unit: string, format: (n: number) => string): SVGElement {
    const { WIDTH, PLOT, PAD, R } = PerTaskPane
    const x = (v: number): number => PAD + (v / domain) * (WIDTH - 2 * PAD - R * 4)
    // values that would overlap share a column, so a stack shows how many there are
    const column = (v: number): number => Math.round(x(v) / (R * 2))
    const counts = new Map<number, number>()
    for (const v of values) counts.set(column(v), (counts.get(column(v)) ?? 0) + 1)
    const tallest = [...counts.values()].reduce((m, n) => Math.max(m, n), 1)
    const gap = Math.min(20, (PLOT - 2 * R) / Math.max(1, tallest - 1))
    const svg = Dom.svg('svg', { class: 'tm-cmp-strip', viewBox: `0 0 ${WIDTH} ${PLOT + 44}`, role: 'img', 'aria-label': `${side.name}: ${values.map(format).join(', ')}` })
    svg.appendChild(Dom.svg('line', { class: 'tm-cmp-grid', x1: '0', x2: String(WIDTH), y1: String(PLOT + 6), y2: String(PLOT + 6) }))
    const stacked = new Map<number, number>()
    values.forEach((v, i) => {
      const col = column(v)
      const n = stacked.get(col) ?? 0
      stacked.set(col, n + 1)
      const dot = Dom.svg('circle', { class: `tm-cmp-dot ${cls}`, cx: String(x(v)), cy: String(PLOT - R - 2 - n * gap), r: String(R) })
      dot.appendChild(Dom.svg('title', {}, document.createTextNode(W.perTask.dot(side.tasks[i]!.name, format(v), unit))))
      svg.appendChild(dot)
    })
    const mid = PerTaskPane.median(values)
    const tick = Dom.svg('rect', { class: 'tm-cmp-tick', x: String(x(mid) - 1.5), y: String(PLOT + 6), width: '3', height: '16' })
    tick.appendChild(Dom.svg('title', {}, document.createTextNode(W.perTask.tick)))
    svg.appendChild(tick)
    const max = values.reduce((m, v) => Math.max(m, v), 0)
    const label = (at: number, v: number, kind: string): void => {
      svg.appendChild(Dom.svg('text', { class: `tm-cmp-val ${kind}`, x: String(Math.min(WIDTH - 24, Math.max(24, at))), y: String(PLOT + 38), 'text-anchor': 'middle' }, document.createTextNode(format(v))))
    }
    label(x(mid), mid, 'mid')
    // the biggest task is named too, moved aside when it would sit on the median's label
    if (max !== mid) label(Math.max(x(max), x(mid) + 56), max, 'max')
    return svg
  }
}
