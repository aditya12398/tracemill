const BEFORE_MS = 1000       // git keeps whole seconds
const LONGEST_CALL_MS = 600_000

/** pairs a commit event that has no sha with the commit git recorded while that call ran */
export class CommitMatch {
  /** the index in `events` of the latest call without a sha that started at or before the commit; -1 when none */
  static find(commitTs: number, events: { ts: number; commit_sha: string }[]): number {
    let best = -1
    events.forEach((e, i) => {
      if (e.commit_sha !== '' || e.ts > commitTs + BEFORE_MS || commitTs - e.ts > LONGEST_CALL_MS) return
      if (best < 0 || e.ts >= events[best]!.ts) best = i
    })
    return best
  }
}
