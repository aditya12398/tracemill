import type { CliEnv } from '../commands/cli-env'
import { ConfigFile } from '../config-file'
import type { AssignReport } from '../failure-modes/assign-report'
import { FailureModeAssigner } from '../failure-modes/failure-mode-assigner'
import { CountChecker } from './count-checker'
import type { Ingestor } from './ingestor'
import { IngestorFactory } from './ingestor-factory'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

const PROGRESS_MS = 1000
const RECOUNTS = 3
const DAMAGED = 'database is damaged: run restore'
const DAMAGE_HINTS = ['not a database', 'malformed', 'disk image', 'encrypted']

/** the ingest and count check that migrate and restore share */
export class TrajectoryRebuild {
  /** opens the database, ingests every log, checks the counts; returns the exit code */
  static async run(env: CliEnv, ingestor?: Ingestor, assigner?: { assignAll(ids: string[], options?: { fresh?: boolean }): AssignReport }): Promise<number> {
    const store = new SqliteTrajectoryStore()
    try {
      try {
        store.open(`${env.pipelineDir}/trajectories.db`)
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        env.err(DAMAGE_HINTS.some((h) => message.includes(h)) ? DAMAGED : message)
        return 1
      }
      const run = ingestor ?? IngestorFactory.create(env, store)
      let last = -Infinity
      const progress = (done: number, total: number): void => {
        const t = env.now()
        if (done === total || t - last >= PROGRESS_MS) {
          last = t
          env.out(`ingest: ${done} of ${total} files`)
        }
      }
      // every log from the top: an earlier version may have left steps behind, also where the counts agree
      store.deleteCursors()
      const report = await run.ingestAll(progress)
      if (report.malformed > 0) env.out(`malformed: ${report.malformed}`)
      const { config } = await ConfigFile.load(env.files, `${env.pipelineDir}/process-config.json`)
      const checker = new CountChecker(env.files, env.eventsRoot, config)
      let c = await checker.check(store)
      // a session that is open adds lines between the import and the count: read what is new and count again
      for (let i = 0; i < RECOUNTS && !c.ok && c.sourceEvents > c.dbSteps; i++) {
        const before = checker.logged
        await run.ingestAll()
        c = await checker.check(store)
        if (c.ok) break
        // what the logs held before this pass must be in the database now; only what came during it may wait
        const stored = new Set(store.stepIds())
        if (![...before].every((id) => stored.has(id)) || ![...stored].every((id) => checker.logged.has(id))) break
        if (i === RECOUNTS - 1) {
          env.out(`a session is writing now: ${c.sourceEvents - c.dbSteps} newest steps come with the next ingest`)
          c = { ...c, ok: true }
        }
      }
      env.out(`counts: source ${c.sourceEvents} events in ${c.sourceSessions} sessions, database ${c.dbSteps} steps in ${c.dbSessions} sessions`)
      if (!c.ok) {
        env.out('MISMATCH')
        return 1
      }
      const marks = (assigner ?? new FailureModeAssigner(store, config)).assignAll(store.sessionIds(), { fresh: true })
      env.out(`failure modes: ${marks.assigned} steps marked in ${marks.sessions} sessions`)
      env.out('done')
      return 0
    } catch (e) {
      env.err(e instanceof Error ? e.message : String(e))
      return 1
    } finally {
      store.close()
    }
  }
}
