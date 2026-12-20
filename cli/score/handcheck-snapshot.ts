import type { HandCheckLog } from '../handcheck/hand-check-log'
import type { HandcheckLookup } from './handcheck-lookup'

/** adapter: task 08's HandCheckLog.passes() is async, HandcheckLookup is sync; read the detectors once, then answer from memory */
export class HandcheckSnapshot implements HandcheckLookup {
  static readonly DETECTORS = ['mode:loop', 'mode:rework', 'correction'] as const

  private constructor(private readonly passing: ReadonlySet<string>) {}

  static async from(log: HandCheckLog, detectors: readonly string[] = HandcheckSnapshot.DETECTORS): Promise<HandcheckSnapshot> {
    const ok = new Set<string>()
    for (const d of detectors) if (await log.passes(d)) ok.add(d)
    return new HandcheckSnapshot(ok)
  }

  passed(detector: string): boolean {
    return this.passing.has(detector)
  }
}
