import type { HotspotSource } from './hotspot-source'
import type { FileTally, SessionTally } from './hotspot-types'
import { TallyFactory } from './tally-factory'

/** test helper: a tally; loops carries the trouble so the breakdown agrees with troubleEvents */
export function tally(touches: number, trouble: number, extra: Partial<FileTally> = {}): FileTally {
  const t = TallyFactory.tally()
  t.touches = touches
  t.troubleEvents = trouble
  t.breakdown.loops.count = trouble
  t.breakdown.loops.evidence = Array.from({ length: Math.min(trouble, 20) }, (_, i) => `step:e${i}`)
  return Object.assign(t, extra)
}

export function session(id: string, files: Record<string, FileTally>): SessionTally {
  return { sessionId: id, files: new Map(Object.entries(files)) }
}

export class StubSource implements HotspotSource {
  constructor(private readonly sessions: SessionTally[], private readonly missing: string[] = []) {}
  tallies(): SessionTally[] { return this.sessions }
  signalsMissing(): string[] { return this.missing }
}
