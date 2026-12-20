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
  static open(dbPath: string, contentOn: boolean): QueryService {
    const db = ReadOnlyDatabase.open(dbPath)
    try {
      return new ReadOnlyQueryService(
        db,
        { steps: new SqliteStepSource(), failures: new SqliteFailureSource(), hotspots: new DatabaseHotspotSource(), scores: new DatabaseScoreSource() },
        new SqliteContentReader(db, contentOn),
      )
    } catch (e) {
      db.close()
      throw e
    }
  }
}
