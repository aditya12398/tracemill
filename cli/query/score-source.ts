import type { Database } from 'bun:sqlite'

import type { QueryOptions, QueryRow } from './query-types'

export interface ScoreSource {
  scores(db: Database, o: QueryOptions): { rows: QueryRow[]; total: number; notices: string[] }
}
