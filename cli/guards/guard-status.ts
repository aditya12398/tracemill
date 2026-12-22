import type { FileStore } from '../../hooks/process/file-store'
import { GuardFile, type GuardMode } from '../../hooks/process/guard/guard-file'
import { GuardFireLog } from '../../hooks/process/guard/guard-fire-log'
import { ProofBook } from '../proof/proof-book'

/** one guard the user switched on, with what it did in real sessions */
export interface GuardState { id: string; title: string; mode: GuardMode; fired: number; failed: number; worked: number; proof: 'proven' | 'rejected' | 'none' | 'unknown' }

/** the guards of one project as they are, for the report; an empty list means none is switched on */
export class GuardStatus {
  static async of(files: FileStore, pipelineDir: string, caseName: string, now: () => number): Promise<GuardState[]> {
    const live = GuardFile.parse(await files.read(GuardFile.path(pipelineDir, caseName)))
    if (live.length === 0) return []
    const counts = await new GuardFireLog(files, pipelineDir).counts(caseName)
    const book = new ProofBook(files, pipelineDir, caseName, now)
    const damaged = await book.damaged()
    return Promise.all(live.map(async (g): Promise<GuardState> => {
      const status = await book.status(g.rule)
      return {
        id: g.rule.id, title: g.rule.title, mode: g.mode, ...(counts.get(g.rule.id) ?? { fired: 0, failed: 0, worked: 0 }),
        proof: status === 'rejected' ? 'rejected' : damaged ? 'unknown' : ProofBook.proven(status) ? 'proven' : 'none',
      }
    }))
  }
}
