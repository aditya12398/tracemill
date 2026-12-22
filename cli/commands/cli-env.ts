import type { ReportJudgeOutcome } from '../judge/report-judge'
import type { Lock } from '../proof/proof-book'
import type { FileStore } from '../../hooks/process/file-store'

export interface CliEnv {
  pipelineDir: string
  eventsRoot: string
  out: (s: string) => void
  err: (s: string) => void
  files: FileStore
  now: () => number
  /** session titles by id; absent means ids are shown */
  sessionNames?: (ids: string[]) => Promise<Record<string, string>>
  /** session id to its git branch */
  sessionBranches?: (ids: string[]) => Promise<Record<string, string>>
  /** One line of input; null at EOF. Absent means no interactive input. */
  readLine?: () => Promise<string | null>
  /** keeps two commands from changing one file at once; absent means nothing else runs */
  lock?: Lock
  /** the AI check run on every report build */
  judgeRun?: (dbPath: string, caseName: string) => Promise<ReportJudgeOutcome>
}
