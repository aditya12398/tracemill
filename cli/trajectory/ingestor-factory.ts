import { dirname, join } from 'node:path'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import type { FileStore } from '../../hooks/process/file-store'
import type { Ingestor } from './ingestor'
import { JsonlIngestor } from './jsonl-ingestor'
import { ProjectSessionLabels } from './project-session-labels'
import { SessionTaskIndexer } from './session-task-indexer'
import type { TrajectoryStore } from './trajectory-store'

/** the ingestor that also fills the session and task tables */
export class IngestorFactory {
  static create(env: { files: FileStore; eventsRoot: string; pipelineDir: string }, store: TrajectoryStore): Ingestor {
    const labels = new ProjectSessionLabels(join(dirname(env.pipelineDir), 'projects'))
    const indexer = new SessionTaskIndexer(env.files, store, env.eventsRoot, DEFAULT_CONFIG, labels)
    return new JsonlIngestor(env.files, store, env.eventsRoot, indexer)
  }
}
