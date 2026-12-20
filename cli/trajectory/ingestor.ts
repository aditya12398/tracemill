export interface IngestReport {
  files: number
  skipped: number
  lines: number
  malformed: number
  steps: number
  tasks: number
  stopped?: boolean
}

export interface IngestOptions {
  shouldStop?: () => boolean
}

export interface Ingestor {
  ingestAll(onProgress?: (done: number, total: number, file: string) => void, options?: IngestOptions): Promise<IngestReport>
}
