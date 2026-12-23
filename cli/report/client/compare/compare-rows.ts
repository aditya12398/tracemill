import type { AxisId } from '../../../score/axis-id'
import type { ScoreResult } from '../../../score/score-result'
import { Format } from '../../../viewer/client/format'
import { BeforeAfterModel, type Measured, type SideFigures } from '../before-after-model'
import { COMPARE_BOARD_WORDS as W, type CompareRowId } from '../words/compare-board-words'
import type { Signals } from './side-signals'

/** One side of the comparison: its per-task figures, what Autonomy and Quality rest on, and its session's score when it is one session. */
export interface CompareInput extends Signals {
  figures: SideFigures
  /** the report scorer's result; null when the side is not one scored session */
  score: ScoreResult | null
}

export interface CompareRow {
  id: CompareRowId
  group: 'down' | 'up'
  label: string
  hint: string
  aText: string
  bText: string
  verdict: 'better' | 'worse' | 'same' | 'missing'
  /** on the three averages: how many tasks each side's figure is over */
  over?: [string, string]
  /** a change resting on fewer than MIN_EVENTS events: drawn faint, not counted as better or worse */
  thin: boolean
  /** bar length, 0 to 1; 0 draws no bar */
  size: number
  /** the change, in words, with its base */
  text: string
}

export type Tally = Record<CompareRow['verdict'] | 'thin', number>

interface Spec {
  id: CompareRowId
  up?: boolean
  value: (side: CompareInput) => number | null
  format: (n: number) => string
  /** how many logged things the figure counts on one side */
  events: (side: CompareInput) => number
  points?: boolean
  /** an average over the tasks measured for it */
  averaged?: keyof Measured
}

/** The nine rows of the board, judged: which way is good, how far, and on how much. */
export class CompareRows {
  static readonly MIN_EVENTS = 10

  private static readonly SPECS: Spec[] = [
    { id: 'time', averaged: 'time', value: (s) => CompareRows.positive(s, s.figures.activeMsPerTask), format: Format.duration, events: (s) => CompareRows.calls(s) },
    { id: 'output', averaged: 'output', value: (s) => CompareRows.positive(s, s.figures.outputPerTask), format: (n) => Format.count(Math.round(n)), events: (s) => CompareRows.calls(s) },
    { id: 'loops', value: (s) => (s.figures.tasks ? s.figures.loopsPerTask : null), format: (n) => n.toFixed(1), events: (s) => Math.round(s.figures.loopsPerTask * s.figures.tasks) },
    { id: 'rework', value: (s) => (s.figures.tasks ? s.figures.reworkPerTask : null), format: (n) => n.toFixed(1), events: (s) => Math.round(s.figures.reworkPerTask * s.figures.tasks) },
    { id: 'steps', averaged: 'steps', value: (s) => CompareRows.positive(s, s.figures.stepsPerTask), format: (n) => n.toFixed(1), events: (s) => CompareRows.calls(s) },
    { id: 'lost', value: () => null, format: String, events: () => 0 },
    { id: 'finish', up: true, points: true, value: (s) => (s.figures.finished === null || !s.figures.tasks ? null : s.figures.finished / s.figures.tasks), format: (n) => `${Math.round(n * 100)}%`, events: (s) => s.figures.tasks },
    { id: 'autonomy', up: true, value: (s) => CompareRows.axis(s, 'autonomy', 'raw'), format: (n) => String(Math.round(n)), events: (s) => s.stepIns },
    { id: 'quality', up: true, value: (s) => CompareRows.axis(s, 'quality', 'score'), format: (n) => String(Math.round(n)), events: (s) => s.qualitySignals },
  ]

  static of(a: CompareInput, b: CompareInput): CompareRow[] {
    return CompareRows.SPECS.map((spec) => CompareRows.row(spec, a, b))
  }

  static tally(rows: CompareRow[]): Tally {
    const out: Tally = { better: 0, worse: 0, same: 0, missing: 0, thin: 0 }
    for (const r of rows) out[r.thin ? 'thin' : r.verdict]++
    return out
  }

  /** the answer line, from the solid changes only: the first better one and the first two worse ones */
  static answer(rows: CompareRow[], a: string, b: string): string {
    const order = Object.keys(W.phrases) as (keyof typeof W.phrases)[]
    const pick = (verdict: 'better' | 'worse', most: number): string[] =>
      order.filter((id) => rows.some((r) => r.id === id && r.verdict === verdict && !r.thin))
        .slice(0, most).map((id) => W.phrases[id][verdict === 'better' ? 0 : 1])
    return W.answer(a, b, pick('better', 1), pick('worse', 2))
  }

  private static row(spec: Spec, sideA: CompareInput, sideB: CompareInput): CompareRow {
    const a = spec.value(sideA)
    const b = spec.value(sideB)
    const words = W.rows[spec.id]
    const base = {
      id: spec.id, group: spec.up ? 'up' as const : 'down' as const, label: words.label, hint: words.hint,
      aText: a === null ? W.missing : spec.format(a), bText: b === null ? W.missing : spec.format(b),
      ...(spec.averaged ? { over: [sideA, sideB].map((s) => W.over(s.figures.measured[spec.averaged!])) as [string, string] } : {}),
    }
    if (a === null || b === null) {
      return { ...base, verdict: 'missing', thin: false, size: 0, text: spec.id === 'lost' ? W.lostNote : W.missing }
    }
    const rel = a === 0 ? null : (b - a) / a
    if (a === b || (rel !== null && Math.abs(rel) < BeforeAfterModel.SAME_WITHIN)) {
      return { ...base, verdict: 'same', thin: false, size: 0, text: W.same }
    }
    const up = b > a
    const pct = rel === null ? 100 : Math.abs(rel) * 100
    const points = Math.round(Math.abs(b - a) * 100)
    let text: string
    if (spec.points) text = up ? W.pointsAbove(points) : W.pointsBelow(points)
    else if (a === 0) text = W.fromNone
    else if (b === 0) text = W.noneLeft
    else text = up ? W.more(pct) : W.less(pct)
    return {
      ...base,
      verdict: up === (spec.up === true) ? 'better' : 'worse',
      thin: spec.events(sideA) + spec.events(sideB) < CompareRows.MIN_EVENTS,
      size: Math.min(100, pct) / 100,
      text,
    }
  }

  private static calls(side: CompareInput): number {
    return Math.round(side.figures.stepsPerTask * side.figures.measured.steps)
  }

  /** 0 here means nothing was logged (no time, tokens or calls), not a measurement of none */
  private static positive(side: CompareInput, n: number): number | null {
    return side.figures.tasks > 0 && n > 0 ? n : null
  }

  private static axis(side: CompareInput, id: AxisId, field: 'raw' | 'score'): number | null {
    return side.score?.axes.find((x) => x.axis === id)?.[field] ?? null
  }
}
