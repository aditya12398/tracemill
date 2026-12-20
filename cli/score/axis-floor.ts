import type { AxisId } from './axis-id'

/** fixed absolute floors, draft until X3: [raw below this, highest score allowed], upper bound exclusive */
const SUCCESS_STEPS: [number, number][] = [[0.25, 40], [0.5, 60]]
const RELIABILITY_STEPS: [number, number][] = [[0.7, 40], [0.85, 60]]

/** a harness that fails often cannot score high just by being consistent */
export class AxisFloor {
  /** the highest axis score allowed; a boundary value belongs to the upper side */
  static ceiling(axis: AxisId, raw: number): number {
    const steps = axis === 'success' ? SUCCESS_STEPS : axis === 'reliability' ? RELIABILITY_STEPS : []
    for (const [below, cap] of steps) if (raw < below) return cap
    return 100
  }
}
