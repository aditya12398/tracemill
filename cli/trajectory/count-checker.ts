import type { ProcessConfig } from '../../hooks/process/config'
import { EventStore } from '../../hooks/process/event-store'
import type { FileStore } from '../../hooks/process/file-store'
import type { TrajectoryStore } from './trajectory-store'

export interface CountCheck { sourceEvents: number; sourceSessions: number; dbSteps: number; dbSessions: number; ok: boolean }

/** compares what the logs hold with what the database holds, both counted from lines that parse */
export class CountChecker {
  /** the ids the logs held at the last check */
  logged: ReadonlySet<string> = new Set()

  constructor(
    private readonly files: FileStore,
    private readonly root: string,
    private readonly config: ProcessConfig,
  ) {}

  async check(store: TrajectoryStore): Promise<CountCheck> {
    const events = new EventStore({ files: this.files, root: this.root, config: this.config, warn: () => {} })
    const ids = new Set<string>()
    const sessions = new Set<string>()
    for (const name of await events.cases()) {
      if (name.includes('/') || name.includes('\n')) continue
      for (const e of await events.readCase(name)) {
        ids.add(e.id)
        sessions.add(e.session_id)
      }
    }
    this.logged = ids
    const dbSteps = store.countSteps()
    const dbSessions = store.countSessions()
    return {
      sourceEvents: ids.size,
      sourceSessions: sessions.size,
      dbSteps,
      dbSessions,
      ok: ids.size === dbSteps && sessions.size === dbSessions,
    }
  }
}
