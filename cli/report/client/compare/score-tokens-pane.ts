import type { ProcessEvent } from '../../../../hooks/process/event'
import type { ProcessConfig } from '../../../../hooks/process/config'
import type { ScoreResult } from '../../../score/score-result'
import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import { BeforeAfterModel } from '../before-after-model'
import { SessionName } from '../session-name'
import { COMPARE_BOARD_WORDS as W } from '../words/compare-board-words'

export interface SessionPoint {
  id: string
  name: string
  score: number
  tokens: number
  tasks: number
}

export interface ScoreTokens {
  points: SessionPoint[]
  /** sessions with no score or no logged tokens */
  left: number
  /** the usual score, from the report; null under 3 sessions */
  usual: number | null
}

/** The right pane's second tab: each session's score against its output tokens per task, on a log scale. */
export class ScoreTokensPane {
  private static readonly WIDTH = 440
  private static readonly HEIGHT = 360
  private static readonly LEFT = 36
  private static readonly RIGHT = 424
  private static readonly TOP = 40
  private static readonly BOTTOM = 296
  private static readonly SMALL_UNDER = 5
  private static readonly TICK_ROOM = 34

  /** every session of the project, scored by the report's own scorer (scoresByScope.session) */
  static data(
    events: ProcessEvent[], config: ProcessConfig, scores: Record<string, ScoreResult | null>,
    names: Record<string, string>, usual: number | null,
  ): ScoreTokens {
    const bySession = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const list = bySession.get(e.session_id)
      if (list) list.push(e)
      else bySession.set(e.session_id, [e])
    }
    const points: SessionPoint[] = []
    const labels = SessionName.of(bySession.keys(), names)
    for (const [id, list] of bySession) {
      const score = scores[id]?.composite
      if (score === null || score === undefined) continue
      const figures = BeforeAfterModel.figures(list, config)
      if (figures.outputPerTask <= 0) continue
      points.push({ id, name: labels.get(id)!, score, tokens: figures.outputPerTask, tasks: figures.tasks })
    }
    return { points, left: bySession.size - points.length, usual }
  }

  /** the ends of the log axis: the 1-2-5 numbers just outside the data */
  static domain(tokens: number[]): [number, number] {
    const low = tokens.reduce((m, v) => Math.min(m, v), Infinity)
    const high = tokens.reduce((m, v) => Math.max(m, v), 0)
    const steps = ScoreTokensPane.steps(low / 10, high * 10)
    const from = steps.filter((s) => s <= low).at(-1)!
    const to = steps.find((s) => s >= high && s > from)!
    return [from, to]
  }

  static render(data: ScoreTokens, a: string | null, b: string | null, about: { otherRun?: boolean; filtered?: boolean } = {}): HTMLElement {
    const root = Dom.el('div', { class: 'tm-cmp-pane' })
    if (!data.points.length) {
      root.appendChild(Dom.el('p', { class: 'tm-cmp-none' }, W.scatter.none))
      return root
    }
    const pointA = data.points.find((p) => p.id === a) ?? null
    const pointB = data.points.find((p) => p.id === b) ?? null
    root.appendChild(Dom.el('p', { class: 'tm-cmp-note' }, W.scatter.note))
    root.appendChild(ScoreTokensPane.plot(data, pointA, pointB))
    const reading = pointA && pointB
      ? W.scatter.reading(Math.round(pointB.score - pointA.score), Math.round((pointB.tokens / pointA.tokens - 1) * 100))
      : about.otherRun ? W.scatter.otherRun : W.scatter.notOneSession
    root.appendChild(Dom.el('p', { class: 'tm-cmp-reading' }, reading))
    if (about.filtered) root.appendChild(Dom.el('p', { class: 'tm-cmp-note' }, W.scatter.unfiltered))
    if (data.left > 0) root.appendChild(Dom.el('p', { class: 'tm-cmp-note' }, W.scatter.left(data.left)))
    return root
  }

  private static steps(from: number, to: number): number[] {
    const out: number[] = []
    for (let p = Math.floor(Math.log10(from)); p <= Math.ceil(Math.log10(to)); p++) for (const m of [1, 2, 5]) out.push(m * 10 ** p)
    return out
  }

  private static plot(data: ScoreTokens, a: SessionPoint | null, b: SessionPoint | null): SVGElement {
    const { WIDTH, HEIGHT, LEFT, RIGHT, TOP, BOTTOM } = ScoreTokensPane
    const [from, to] = ScoreTokensPane.domain(data.points.map((p) => p.tokens))
    const lowest = data.points.reduce((m, p) => Math.min(m, p.score), data.usual ?? 100)
    const floor = Math.max(0, Math.floor((lowest - 1) / 10) * 10)
    const x = (v: number): number => LEFT + (Math.log10(v / from) / Math.log10(to / from)) * (RIGHT - LEFT)
    const y = (s: number): number => BOTTOM - ((s - floor) / (100 - floor)) * (BOTTOM - TOP)
    const svg = Dom.svg('svg', { class: 'tm-cmp-scatter', viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'group', 'aria-label': W.tabs.score })
    const add = (tag: string, attrs: Record<string, string>, title?: string): SVGElement => {
      const node = Dom.svg(tag, attrs)
      if (title) node.appendChild(Dom.svg('title', {}, document.createTextNode(title)))
      svg.appendChild(node)
      return node
    }
    const text = (at: number, down: number, s: string, anchor: 'start' | 'middle' | 'end', cls = 'tm-cmp-val', title?: string): void => {
      const node = add('text', { class: cls, x: String(at), y: String(down), 'text-anchor': anchor })
      node.appendChild(document.createTextNode(s))
      if (title) node.appendChild(Dom.svg('title', {}, document.createTextNode(title)))
    }
    const line = (x1: number, y1: number, x2: number, y2: number, cls: string, title?: string): void => {
      add('line', { class: cls, x1: String(x1), y1: String(y1), x2: String(x2), y2: String(y2) }, title)
    }

    const stepY = 100 - floor > 50 ? 20 : 10
    for (let s = floor; s <= 100; s += stepY) {
      line(LEFT, y(s), RIGHT, y(s), 'tm-cmp-grid')
      text(LEFT - 8, y(s) + 4, String(s), 'end')
    }
    let last = -Infinity
    for (const v of ScoreTokensPane.steps(from, to).filter((s) => s >= from && s <= to)) {
      if (x(v) - last < ScoreTokensPane.TICK_ROOM) continue
      last = x(v)
      line(x(v), BOTTOM, x(v), BOTTOM + 6, 'tm-cmp-tickline')
      text(x(v), BOTTOM + 20, v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v), 'middle')
    }
    text(LEFT, BOTTOM + 40, W.scatter.xAxis, 'start', 'tm-cmp-val', W.scatter.xAxisHint)

    const sorted = data.points.map((p) => p.tokens).sort((m, n) => m - n)
    const mid = Math.floor(sorted.length / 2)
    const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
    line(x(median), TOP - 6, x(median), BOTTOM, 'tm-cmp-mid', W.scatter.medianHint(median))
    text(x(median) - 8, TOP - 16, W.scatter.fewer, 'end')
    text(x(median) + 8, TOP - 16, W.scatter.more, 'start')
    if (data.usual !== null) {
      line(LEFT, y(data.usual), RIGHT, y(data.usual), 'tm-cmp-usual', W.scatter.usualHint)
      text(RIGHT, y(data.usual) - 8, W.scatter.above(Math.round(data.usual)), 'end')
      text(RIGHT, y(data.usual) + 16, W.scatter.below, 'end')
    }

    const dot = (p: SessionPoint, cls: string, r: number): void => {
      const small = p.tasks < ScoreTokensPane.SMALL_UNDER
      const hint = W.scatter.dot(p.name, Math.round(p.score), p.tokens, p.tasks)
      add('circle', { class: `tm-cmp-dot ${cls}${small ? ' open' : ''}`, cx: String(x(p.tokens)), cy: String(y(p.score)), r: String(r) },
        small ? `${hint} ${W.scatter.openHint}` : hint)
    }
    for (const p of data.points) if (p !== a && p !== b) dot(p, 'other', 4.5)
    if (a && b) {
      const [ax, ay, bx, by] = [x(a.tokens), y(a.score), x(b.tokens), y(b.score)]
      const length = Math.hypot(bx - ax, by - ay)
      if (length > 24) {
        const [ux, uy] = [(bx - ax) / length, (by - ay) / length]
        const [ex, ey] = [bx - ux * 11, by - uy * 11]
        line(ax + ux * 10, ay + uy * 10, ex - ux * 9, ey - uy * 9, 'tm-cmp-arrow')
        add('path', { class: 'tm-cmp-head', d: `M${ex} ${ey}L${ex - ux * 11 - uy * 5.5} ${ey - uy * 11 + ux * 5.5}L${ex - ux * 11 + uy * 5.5} ${ey - uy * 11 - ux * 5.5}Z` })
      }
    }
    for (const [p, cls, letter] of [[a, 'a', 'A'], [b, 'b', 'B']] as const) {
      if (!p) continue
      dot(p, cls, 8.5)
      text(x(p.tokens) - 13, y(p.score) + 5, letter, 'end', `tm-cmp-letter ${cls}`)
    }
    return svg
  }
}
