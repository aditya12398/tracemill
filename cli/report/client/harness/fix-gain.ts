import type { HarnessData, HarnessFix } from './harness-data'

/** Shares 0..1 of unseen tasks finished; null where not measured. */
export interface Gain { before: number | null; after: number | null }

/** What one fix changed: the finished share of the round before it was added, then its own unseen result. */
export class FixGain {
  static of(data: HarnessData, fix: HarnessFix): Gain {
    const prev = fix.addedRound === null ? undefined : data.rounds.find((r) => r.round === fix.addedRound! - 1)
    const before = prev?.finished ? prev.finished.mean : null
    const after = fix.observed.unseen ? fix.observed.unseen.mean : null
    return { before, after }
  }
}
