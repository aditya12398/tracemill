import { existsSync } from 'node:fs'

import type { CliEnv } from '../commands/cli-env'
import { QueryBootstrap } from '../query/query-bootstrap'

/** brings the default database up to date before a report reads it; only new log lines are read, so it is quick after the first time */
export class ReportDatabase {
  /** false when it could not be done; the report is still built and says so itself */
  static async refresh(env: CliEnv, dbPath: string): Promise<boolean> {
    if (!existsSync(env.pipelineDir)) return false
    try {
      await new QueryBootstrap(env.files, env.eventsRoot, dbPath).ensure({ refresh: true }, () => {})
      return true
    } catch (e) {
      env.err(`the database could not be brought up to date: ${e instanceof Error ? e.message : String(e)}. Try: tracemill migrate`)
      return false
    }
  }
}
