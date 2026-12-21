import { existsSync } from 'node:fs'
import { dirname } from 'node:path'

import type { FileStore } from '../../hooks/process/file-store'
import { ConfigFile } from '../config-file'
import { FailureModeAssigner } from '../failure-modes/failure-mode-assigner'
import { IngestorFactory } from '../trajectory/ingestor-factory'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'

/** builds the database from the event logs on first use, or on request; writes only the database */
export class QueryBootstrap {
  constructor(
    private readonly files: FileStore,
    private readonly eventsRoot: string,
    private readonly dbPath: string,
    private readonly assigner?: { assignAll(ids: string[], options?: { fresh?: boolean }): unknown },
  ) {}

  async ensure(options: { refresh: boolean }, onProgress: (done: number, total: number) => void): Promise<{ built: boolean }> {
    if (existsSync(this.dbPath) && !options.refresh) return { built: false }
    const store = new SqliteTrajectoryStore()
    store.open(this.dbPath)
    try {
      const env = { files: this.files, eventsRoot: this.eventsRoot, pipelineDir: dirname(this.dbPath) }
      await IngestorFactory.create(env, store).ingestAll((done, total) => onProgress(done, total))
      // the same step migrate takes: without it no step carries a failure mode and the report has none
      const { config } = await ConfigFile.load(this.files, `${env.pipelineDir}/process-config.json`)
      ;(this.assigner ?? new FailureModeAssigner(store, config)).assignAll(store.sessionIds(), { fresh: true })
    } finally {
      store.close()
    }
    return { built: true }
  }
}
