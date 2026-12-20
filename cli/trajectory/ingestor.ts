export interface IngestReport { files: number; skipped: number; lines: number; malformed: number; steps: number; tasks: number }
export interface Ingestor {
  ingestAll(onProgress?: (done: number, total: number, file: string) => void): Promise<IngestReport>
}
