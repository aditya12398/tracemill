import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { BackupCopier } from './backup-copier'

/** Says whether older logs were imported: the import copies them to backups/events-<time> first, so a finished copy is the proof. */
export class ImportBackup {
  static exists(pipelineDir: string): boolean {
    try {
      return readdirSync(join(pipelineDir, 'backups')).some((name) => name.startsWith('events-') && !name.endsWith(BackupCopier.PART))
    } catch {
      // no backups folder: nothing was imported
      return false
    }
  }
}
