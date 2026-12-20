import type { Database } from 'bun:sqlite'

import type { ContentReader } from './content-reader'
import type { QueryOptions, QueryRow } from './query-types'

export interface StepSource {
  steps(db: Database, o: QueryOptions, content: ContentReader): { rows: QueryRow[]; total: number }
}
