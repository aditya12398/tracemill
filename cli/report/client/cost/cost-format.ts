import { Format } from '../../../viewer/client/format'
import type { CostView } from '../words/cost-words'

/** How Cost writes its figures: tokens in words ("360 thousand", "2.89 million"), time as Format.duration, shares that name nothing when empty. */
export class CostFormat {
  static tokens(n: number): string {
    const v = Math.round(n)
    if (v >= 999_500_000) return `${+(v / 1e9).toPrecision(3)} billion`
    if (v >= 999_500) return `${+(v / 1e6).toPrecision(3)} million`
    if (v >= 10_000) return `${Math.round(v / 1e3)} thousand`
    return v.toLocaleString('en-US')
  }

  /** an amount in the view's unit: "204 thousand tokens" or "36m 40s" */
  static amount(view: CostView, n: number): string {
    return view === 'tokens' ? `${CostFormat.tokens(n)} tokens` : CostFormat.duration(n)
  }

  /** the figure alone, for the numbers row */
  static figure(view: CostView, n: number): string {
    return view === 'tokens' ? CostFormat.tokens(n) : CostFormat.duration(n)
  }

  static duration(ms: number): string {
    return ms <= 0 ? '0s' : Format.duration(ms)
  }

  /** a share for a number: "37%", "<1%", "0%" */
  static pct(v: number, base: number): string {
    if (!(base > 0) || v <= 0) return '0%'
    const p = (v / base) * 100
    return p < 0.5 ? '<1%' : `${Math.round(p)}%`
  }

  /** a share for a node: "none" when nothing passes through it */
  static share(v: number, base: number, none: string): string {
    return v > 0 && base > 0 ? CostFormat.pct(v, base) : none
  }

  static median(values: number[]): number {
    if (values.length === 0) return 0
    const s = [...values].sort((a, b) => a - b)
    const m = s.length >> 1
    return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
  }
}
