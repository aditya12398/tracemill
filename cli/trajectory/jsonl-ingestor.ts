import type { FileStore } from '../../hooks/process/file-store'
import type { TrajectoryStore } from './trajectory-store'
import type { Ingestor, IngestReport } from './ingestor'

export class JsonlIngestor implements Ingestor {
  constructor(private readonly files: FileStore, private readonly store: TrajectoryStore, private readonly eventsRoot: string) {}

  async ingestAll(onProgress?: (done: number, total: number, file: string) => void): Promise<IngestReport> {
    throw new Error('not implemented')
  }
}
