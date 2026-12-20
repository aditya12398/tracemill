import { existsSync } from 'node:fs'

import { BaselineRecorder } from '../trajectory/baselines/baseline-recorder'
import { NoDetectorChecks } from '../trajectory/baselines/detector-checks'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { CliEnv } from './cli-env'

const PROGRESS_MS = 1000

/** records the baselines (C1, C2, C5, C6, C7) from the trajectory database and the logs */
export class BaselinesCommand {
  static async run(_args: string[], env: CliEnv): Promise<number> {
    const dbPath = `${env.pipelineDir}/trajectories.db`
    if (!existsSync(dbPath)) {
      env.err('no database: run migrate')
      return 2
    }
    const store = new SqliteTrajectoryStore()
    try {
      store.open(dbPath)
      let last = -Infinity
      const report = await new BaselineRecorder(env.files, store, env.eventsRoot, new NoDetectorChecks(), undefined, env.now).record((done, total) => {
        const t = env.now()
        if (done === total || t - last >= PROGRESS_MS) {
          last = t
          env.out(`baselines: ${done} of ${total} sessions`)
        }
      })
      env.out(`tasks ${report.tasks}, evidence links ${report.evidence}, files ${report.files}, types ${report.types}`)
      if (report.lowConfidence.length > 0) env.out(`low confidence: ${report.lowConfidence.join(', ')}`)
      return 0
    } catch (e) {
      env.err(`baselines failed: ${e instanceof Error ? e.message : String(e)}`)
      return 1
    } finally {
      store.close()
    }
  }
}
