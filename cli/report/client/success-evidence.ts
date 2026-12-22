import type { ProcessEvent } from '../../../hooks/process/event'
import type { AxisScore, ScoreResult } from '../../score/score-result'

/**
 * Tells a Success score that was measured from one that is only the fixed floor.
 * The floor (`AxisFloor`: Success raw under 0.25 is capped at 40) also applies when no
 * commit or test result was ever recorded, which is missing data, not a bad result.
 */
export class SuccessEvidence {
  /** the data's own plain-words reason (1.0 adds `missingReason` per area), else ours for an unmeasured Success, else null */
  static reason(axis: AxisScore | undefined, events: ProcessEvent[], successText: string): string | null {
    const given = (axis as (AxisScore & { missingReason?: string | null }) | undefined)?.missingReason
    if (given) return given
    return SuccessEvidence.isMissing(axis, events) ? successText : null
  }

  /** true when the data gives a missing reason, or this axis is Success held at the floor with no commit or test result */
  static isMissing(axis: AxisScore | undefined, events: ProcessEvent[]): boolean {
    if ((axis as (AxisScore & { missingReason?: string | null }) | undefined)?.missingReason) return true
    if (axis === undefined || axis.axis !== 'success') return false
    if (axis.score === null || !axis.floorApplied) return false
    return !events.some((e) => SuccessEvidence.isEvidence(e))
  }

  /** the lowest scored axis, leaving out an unmeasured Success */
  static weakest(score: ScoreResult, events: ProcessEvent[]): AxisScore | null {
    let weakest: AxisScore | null = null
    for (const a of score.axes) {
      if (a.dropped !== null || a.score === null || a.weight <= 0) continue
      if (SuccessEvidence.isMissing(a, events)) continue
      if (weakest === null || a.score < (weakest.score as number)) weakest = a
    }
    return weakest
  }

  private static isEvidence(e: ProcessEvent): boolean {
    if (e.event_type === 'commit' || e.test_report !== undefined) return true
    if (e.outcome?.tests_passed !== undefined || e.outcome?.tests_failed !== undefined) return true
    return e.raw_tool === 'Bash' && e.command_head === 'git' && e.command_sub === 'commit'
  }
}
