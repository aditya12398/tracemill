import { ContextBreakFlag } from './context-break-flag'
import { DeviationFlag } from './deviation-flag'
import { DriftFlag } from './drift-flag'
import { HandoffGapFlag } from './handoff-gap-flag'
import type { Flag, FlagInput } from './flags'
import { HighCostFlag } from './high-cost-flag'
import { IdleWaitFlag } from './idle-wait-flag'
import { LoopFlag } from './loop-flag'
import { ReworkFlag } from './rework-flag'

export class FlagFinder {
  static all(i: FlagInput): Flag[] {
    return [
      ...IdleWaitFlag.find(i),
      ...LoopFlag.find(i),
      ...ReworkFlag.find(i),
      ...HighCostFlag.find(i),
      ...DeviationFlag.find(i),
      ...ContextBreakFlag.find(i),
      ...DriftFlag.find(i),
      ...HandoffGapFlag.find(i),
    ].sort((a, b) => a.at - b.at)
  }
}
