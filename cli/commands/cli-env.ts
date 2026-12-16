import type { FileStore } from '../../hooks/process/file-store'

export interface CliEnv {
  pipelineDir: string
  eventsRoot: string
  out: (s: string) => void
  err: (s: string) => void
  files: FileStore
  now: () => number
  /** One line of input; null at EOF. Absent means no interactive input. */
  readLine?: () => Promise<string | null>
}
