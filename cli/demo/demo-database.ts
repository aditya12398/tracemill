import { join } from 'node:path'

import { FailureModeAssigner } from '../failure-modes/failure-mode-assigner'
import { NodeFileStore } from '../node-file-store'
import { JsonlIngestor } from '../trajectory/jsonl-ingestor'
import { SessionTaskIndexer } from '../trajectory/session-task-indexer'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { Demo } from './demo-data'

/** Writes a made-up project to a folder as recorded logs and reads them into a real trajectory database, the way recorded work gets there. */
export class DemoDatabase {
  /** returns the path of the database */
  static async build(dir: string, demo: Pick<Demo, 'caseName' | 'config' | 'events'>): Promise<string> {
    const files = new NodeFileStore()
    const eventsRoot = join(dir, 'events')
    const dbPath = join(dir, 'trajectories.db')
    const bySession = new Map<string, Demo['events']>()
    for (const e of demo.events) {
      const list = bySession.get(e.session_id)
      if (list) list.push(e)
      else bySession.set(e.session_id, [e])
    }
    for (const [id, events] of bySession) {
      await files.write(join(eventsRoot, demo.caseName, `${id}.jsonl`), events.map((e) => JSON.stringify(e)).join('\n') + '\n')
    }
    const store = new SqliteTrajectoryStore()
    store.open(dbPath)
    try {
      const indexer = new SessionTaskIndexer(files, store, eventsRoot, demo.config)
      await new JsonlIngestor(files, store, eventsRoot, indexer).ingestAll()
      new FailureModeAssigner(store, demo.config).assignAll([...bySession.keys()])
    } finally {
      store.close()
    }
    return dbPath
  }
}
