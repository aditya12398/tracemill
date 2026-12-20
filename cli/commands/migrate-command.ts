import { BackupCopier } from '../trajectory/backup-copier'
import type { Ingestor } from '../trajectory/ingestor'
import { TrajectoryRebuild } from '../trajectory/trajectory-rebuild'
import type { CliEnv } from './cli-env'

export interface MigrateDeps { backup?: BackupCopier; ingestor?: Ingestor }

/** takes a backup of the event logs, builds the trajectory database and proves the counts */
export class MigrateCommand {
  static async run(_args: string[], env: CliEnv, deps: MigrateDeps = {}): Promise<number> {
    // there is no way to skip the backup: --no-backup is not a flag, so it is ignored
    const backup = deps.backup ?? new BackupCopier(env.now)
    let result
    try {
      result = await backup.copy(env.eventsRoot, `${env.pipelineDir}/backups`)
    } catch (e) {
      env.err(e instanceof Error ? e.message : String(e))
      return 1
    }
    if (result.files === 0) env.out('nothing to migrate')
    else env.out(`backup: ${result.path} (${result.files} files, ${result.bytes} bytes)`)
    return TrajectoryRebuild.run(env, deps.ingestor)
  }
}
