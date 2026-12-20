import type { Database } from 'bun:sqlite'

import type { EvidenceRef } from './query-types'

/** turns step ids into evidence references (the log line each step came from); bound parameters only */
export class EvidenceLookup {
  static refs(db: Database, ids: string[]): EvidenceRef[] {
    const query = db.query('SELECT id, src_file, src_offset FROM step WHERE id = ?')
    const out: EvidenceRef[] = []
    for (const id of ids) {
      const r = query.get(id) as { id: string; src_file: string; src_offset: number } | null
      if (r) out.push({ step_id: r.id, src_file: r.src_file, src_offset: r.src_offset })
    }
    return out
  }
}
