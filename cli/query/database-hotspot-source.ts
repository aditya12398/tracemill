import type { Database } from 'bun:sqlite'

import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { MIN_SESSIONS, MIN_TOUCHES, WINDOW_DAYS, type FileHotspot } from '../hotspots/hotspot-types'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import { EvidenceLookup } from './evidence-lookup'
import type { HotspotSource } from './hotspot-source'
import type { QueryOptions, QueryRow } from './query-types'
import { MAX_EVIDENCE } from './query-types'

const DAY_MS = 86_400_000

/** adapter over task 19: ranks files of one project, or of all projects together, on its own read-only handle */
export class DatabaseHotspotSource implements HotspotSource {
  constructor(private readonly now: () => number = Date.now) {}

  hotspots(db: Database, o: QueryOptions): { rows: QueryRow[]; total: number; notices: string[] } {
    const source = new SqliteHotspotSource(db.filename)
    try {
      const cases = o.project !== undefined ? [o.project] : (db.query('SELECT DISTINCT case_name AS c FROM step ORDER BY c').all() as { c: string }[]).map((r) => r.c)
      const since = o.window === '30d' ? this.now() - WINDOW_DAYS * DAY_MS : null
      const parts = cases.flatMap((c) => source.tallies(c, since)).map((tally) => ({ tally, weight: 1 }))
      let files = HotspotRanker.rankTallies(parts).files
      if (o.file !== undefined) files = files.filter((f) => f.path === o.file)
      const low = files.filter((f) => f.lowConfidence).length
      const notices: string[] = []
      if (low > 0) notices.push(`${low} files have too little history to rank (needs ${MIN_SESSIONS} sessions and ${MIN_TOUCHES} touches)`)
      if (source.signalsMissing().length > 0) notices.push(`not recorded yet: ${source.signalsMissing().join(', ')}`)
      return { rows: files.slice(0, o.limit).map((f) => DatabaseHotspotSource.row(db, f)), total: files.length, notices }
    } finally {
      source.close()
    }
  }

  private static row(db: Database, f: FileHotspot): QueryRow {
    const b = f.breakdown
    const ids = new Set<string>()
    for (const list of [b.loops, b.rework, b.failedTests, b.toolErrors, b.corrections]) {
      for (const e of list.evidence) ids.add(e.replace(/^step:/, ''))
    }
    return {
      fields: {
        file: f.path, touches: f.touches, trouble_events: f.troubleEvents, per_touch: f.perTouch,
        sessions: f.sessions, confidence: f.lowConfidence ? 'low' : 'ranked',
      },
      evidence: EvidenceLookup.refs(db, [...ids].slice(0, MAX_EVIDENCE)),
      evidence_total: ids.size,
    }
  }
}
