import { cp, readdir, rm } from 'node:fs/promises'

import { BackupCopier } from '../trajectory/backup-copier'
import { TrajectoryRebuild } from '../trajectory/trajectory-rebuild'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

/** rebuilds the database from the logs; with --logs, first puts a backup back as the logs */
export class RestoreCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const force = args.includes('--force')
    const logs = new CliArgs(args.filter((a) => a !== '--force')).flag('--logs')
    if (logs !== undefined) {
      const code = await RestoreCommand.replaceLogs(logs, force, env)
      if (code !== 0) return code
    }
    const db = `${env.pipelineDir}/trajectories.db`
    for (const f of [db, `${db}-wal`, `${db}-shm`]) await rm(f, { force: true })
    return TrajectoryRebuild.run(env)
  }

  private static async replaceLogs(from: string, force: boolean, env: CliEnv): Promise<number> {
    if ((await BackupCopier.measure(from)).files === 0) {
      env.err('no such backup')
      return 2
    }
    const current = await RestoreCommand.entries(env.eventsRoot)
    if (current.length > 0) {
      if (!force) {
        env.err('the event folder is not empty; add --force to replace it')
        return 2
      }
      try {
        const kept = await new BackupCopier(env.now).copy(env.eventsRoot, `${env.pipelineDir}/backups`)
        env.out(`backup: ${kept.path} (${kept.files} files, ${kept.bytes} bytes)`)
      } catch (e) {
        env.err(e instanceof Error ? e.message : String(e))
        return 1
      }
      for (const name of current) await rm(`${env.eventsRoot}/${name}`, { recursive: true, force: true })
    }
    await cp(from, env.eventsRoot, { recursive: true })
    await BackupCopier.lock(env.eventsRoot)
    return 0
  }

  private static async entries(dir: string): Promise<string[]> {
    try {
      return await readdir(dir)
    } catch {
      return []
    }
  }
}
