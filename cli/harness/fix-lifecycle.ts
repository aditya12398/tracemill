import type { FixStatus } from './harness-data'
import type { FixTransition } from './fix-record'

const MOVES: Record<FixStatus | 'none', FixStatus[]> = {
  none: ['proposed'],
  proposed: ['trial', 'rejected'],
  trial: ['proven', 'rejected'],
  proven: ['enforced', 'removed'],
  enforced: ['proven', 'removed'],
  removed: ['trial'],
  rejected: [],
}

/** which move between two fix statuses is allowed; trial becomes proven only through a gate that accepted */
export class FixLifecycle {
  static allowed(from: FixStatus | null, to: FixStatus, gate?: FixTransition['gate']): string | null {
    const label = from ?? 'no status'
    if (!MOVES[from ?? 'none'].includes(to)) return `a fix cannot move from ${label} to ${to}`
    if (from === 'trial' && to === 'proven' && !(gate?.accepted === true && gate.p <= gate.threshold)) {
      return 'a trial fix becomes proven only after a gate accepted it'
    }
    return null
  }
}
