import { HandCheck } from '../handcheck/hand-check'

/** how far off a share counted on a small set may be: the Wilson 95% range */
export class WilsonRange {
  static of(right: number, of: number): { low: number; high: number } {
    return { low: HandCheck.wilsonLower(right, of), high: 1 - HandCheck.wilsonLower(of - right, of) }
  }

  /** e.g. '74% to 97%' */
  static text(right: number, of: number): string {
    const r = WilsonRange.of(right, of)
    return `${Math.round(r.low * 100)}% to ${Math.round(r.high * 100)}%`
  }
}
