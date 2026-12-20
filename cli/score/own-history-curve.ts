import { createHash } from 'node:crypto'

import { AXIS_IDS, type AxisId } from './axis-id'
import { CurveShape } from './curve-shape'
import { DefaultCurve } from './default-curve'
import { Percentile } from './percentile'
import type { ReferenceCurve } from './reference-curve'
import { MIN_AXIS_SAMPLE } from './score-limits'
import type { CurveAnchorRow } from './score-store'
import type { TaskMode } from './task-mode'

/** the user's own anchors per axis; an axis with too few values keeps the shipped anchors */
export class OwnHistoryCurve implements ReferenceCurve {
  readonly kind = 'own' as const
  readonly version: string
  private readonly anchors = new Map<AxisId, [number, number, number]>()
  private readonly counts = new Map<AxisId, number>()

  constructor(readonly mode: TaskMode | 'all', samples: Record<AxisId, number[]>, finishedTasks: number) {
    for (const axis of AXIS_IDS) {
      const s = (samples[axis] ?? []).filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
      this.counts.set(axis, s.length)
      this.anchors.set(
        axis,
        s.length >= MIN_AXIS_SAMPLE
          ? CurveShape.spread(Percentile.of(s, 0.1), Percentile.of(s, 0.5), Percentile.of(s, 0.9))
          : DefaultCurve.anchors(axis),
      )
    }
    const triples = AXIS_IDS.map((a) => this.anchors.get(a)!.map((v) => Math.round(v * 1e6) / 1e6))
    const hash = createHash('sha1').update(JSON.stringify(triples)).digest('hex').slice(0, 8)
    this.version = `own-1:${mode}:${finishedTasks}:${hash}`
  }

  map(axis: AxisId, raw: number): number {
    const [p10, p50, p90] = this.anchors.get(axis)!
    return CurveShape.at(p10, p50, p90, raw)
  }

  snapshot(): CurveAnchorRow[] {
    return AXIS_IDS.map((axis) => {
      const [p10, p50, p90] = this.anchors.get(axis)!
      return { axis, mode: this.mode, p10, p50, p90, n: this.counts.get(axis)! }
    })
  }
}
