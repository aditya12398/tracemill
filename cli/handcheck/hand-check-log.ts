import type { HandCheckResult } from './hand-check-types'

export interface HandCheckLog {
  record(result: HandCheckResult): Promise<void>
  /** newest result for a detector, or null */
  latest(detector: string): Promise<HandCheckResult | null>
  /** newest result per detector, sorted by detector name */
  all(): Promise<HandCheckResult[]>
  /** true only when the newest result is a pass; a detector never checked is false */
  passes(detector: string): Promise<boolean>
}
