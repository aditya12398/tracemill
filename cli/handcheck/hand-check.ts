import { MIN_PRECISION, MIN_WILSON_LOWER, SAMPLE_SIZE, type HandCheckResult, type SampleItem } from './hand-check-types'

const Z = 1.96

export class HandCheck {
  private readonly z: number

  constructor(options?: { z?: number }) {
    this.z = options?.z ?? Z
  }

  /** Wilson score lower bound for `correct` right out of `n` */
  static wilsonLower(correct: number, n: number, z: number = Z): number {
    if (!(n > 0) || correct < 0 || correct > n) throw new Error('wilson: need 0 <= correct <= n and n > 0')
    const p = correct / n
    const z2 = z * z
    const value = (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n)
    return Math.max(0, Math.min(1, value))
  }

  /** smallest number right out of n that passes both bars (29 for n = 30, z = 1.96) */
  static needed(n: number, z: number = Z): number {
    for (let k = 0; k <= n; k++) {
      if (k / n >= MIN_PRECISION && HandCheck.wilsonLower(k, n, z) >= MIN_WILSON_LOWER) return k
    }
    return n + 1
  }

  /** items are marked samples; outputs override item.predicted by id (a re-run of the detector) */
  evaluate(detector: string, items: SampleItem[], outputs: Map<string, string> | null, at: number): HandCheckResult {
    if (items.length !== SAMPLE_SIZE) throw new Error(`sample must hold ${SAMPLE_SIZE} items (got ${items.length})`)
    const unlabelled = items.filter((item) => item.expected.trim() === '').length
    if (unlabelled > 0) throw new Error(`unlabelled items: ${unlabelled} of ${SAMPLE_SIZE}`)
    const ids = new Set<string>()
    for (const item of items) {
      if (ids.has(item.id)) throw new Error(`duplicate sample id: ${item.id}`)
      ids.add(item.id)
    }
    let correct = 0
    for (const item of items) {
      const predicted = outputs?.get(item.id) ?? item.predicted
      if (predicted === item.expected) correct++
    }
    const precision = correct / SAMPLE_SIZE
    const wilson = HandCheck.wilsonLower(correct, SAMPLE_SIZE, this.z)
    const passes = precision >= MIN_PRECISION && wilson >= MIN_WILSON_LOWER
    return {
      detector,
      at,
      n: SAMPLE_SIZE,
      correct,
      precision,
      wilson_lower: wilson,
      z: this.z,
      verdict: passes ? 'pass' : 'low_confidence',
    }
  }
}
