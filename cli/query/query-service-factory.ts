import type { TaskSettler } from '../score/task-settler'
import { ReadOnlyDatabase } from './read-only-database'
import { DatabaseHotspotSource } from './database-hotspot-source'
import { DatabaseScoreSource } from './database-score-source'
import { ReadOnlyQueryService } from './read-only-query-service'
import type { QueryService } from './query-service'
import { SqliteContentReader } from './sqlite-content-reader'
import { SqliteFailureSource } from './sqlite-failure-source'
import { SqliteStepSource } from './sqlite-step-source'

/** the real wiring; the wave 2 MCP server calls this too */
export class QueryServiceFactory {
  /** settler: who decides whether a task was done; the user's marks count in a score only when the caller read them */
  static open(dbPath: string, contentOn: boolean, settler?: TaskSettler): QueryService {
    const db = ReadOnlyDatabase.open(dbPath)
    try {
      return new ReadOnlyQueryService(
        db,
        { steps: new SqliteStepSource(), failures: new SqliteFailureSource(), hotspots: new DatabaseHotspotSource(), scores: new DatabaseScoreSource(undefined, undefined, settler) },
        new SqliteContentReader(db, contentOn),
      )
    } catch (e) {
      db.close()
      throw e
    }
  }
}
