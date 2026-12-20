import { WINDOW_DAYS, type HotspotWindow, type SessionTally, type StabilityResult } from './hotspot-types'
import { HotspotRanker } from './hotspot-ranker'
import type { HotspotSource } from './hotspot-source'
import { Mulberry32 } from './mulberry32'

const DAY_MS = 86_400_000
const TOP = 5
const MIN_SESSIONS_FOR_CHECK = 5
const THRESHOLD = 0.8
const EPSILON = 1e-9

export interface StabilityOptions { resamples?: number; seed?: number; window?: HotspotWindow }

/** checks that the top five files survive resampling of the sessions */
export class HotspotStability {
  static check(source: HotspotSource, caseName: string, now: number, options: StabilityOptions = {}): StabilityResult {
    const resamples = options.resamples ?? 100
    const sinceTs = (options.window ?? 'all') === '30d' ? now - WINDOW_DAYS * DAY_MS : null
    const tallies = source.tallies(caseName, sinceTs)
    const top = (parts: { tally: SessionTally; weight: number }[]): string[] =>
      HotspotRanker.rankTallies(parts).files.filter((f) => f.rank !== null).slice(0, TOP).map((f) => f.path)
    const topFull = top(tallies.map((tally) => ({ tally, weight: 1 })))
    const fail = (reason: string): StabilityResult => ({ resamples, meanOverlap: 0, minOverlap: 0, passed: false, topFull, reason })
    if (tallies.length < MIN_SESSIONS_FOR_CHECK) return fail('fewer than 5 sessions')
    if (topFull.length === 0) return fail('no ranked files')
    const full = new Set(topFull)
    const random = new Mulberry32(options.seed ?? 1)
    let sum = 0
    let min = 1
    for (let r = 0; r < resamples; r++) {
      const weights = new Array<number>(tallies.length).fill(0)
      for (let i = 0; i < tallies.length; i++) weights[Math.floor(random.next() * tallies.length)]!++
      const got = top(tallies.map((tally, i) => ({ tally, weight: weights[i]! })))
      const overlap = got.filter((p) => full.has(p)).length / full.size
      sum += overlap
      min = Math.min(min, overlap)
    }
    const meanOverlap = resamples === 0 ? 0 : sum / resamples
    return { resamples, meanOverlap, minOverlap: resamples === 0 ? 0 : min, passed: HotspotStability.verdict(meanOverlap), topFull, reason: null }
  }

  /** 0.8 is enough */
  static verdict(meanOverlap: number): boolean {
    return meanOverlap >= THRESHOLD - EPSILON
  }
}
