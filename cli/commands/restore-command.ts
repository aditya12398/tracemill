import { cp, readdir, realpath, rename, rm } from 'node:fs/promises'
import { sep } from 'node:path'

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
    const wrong = await RestoreCommand.unfit(from, env.eventsRoot)
    if (wrong !== null) {
      env.err(wrong)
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
    }
    // copied beside the logs first, so the logs are gone only for the moment of the swap
    const fresh = `${env.eventsRoot}.restore`
    await rm(fresh, { recursive: true, force: true })
    await cp(from, fresh, { recursive: true })
    await BackupCopier.lock(fresh)
    await rm(env.eventsRoot, { recursive: true, force: true })
    await rename(fresh, env.eventsRoot)
    return 0
  }

  /** why this folder cannot take the place of the logs; null when it can */
  private static async unfit(from: string, root: string): Promise<string | null> {
    if (from.replace(/\/+$/, '').endsWith(BackupCopier.PART)) return 'that backup was cut short and is not whole; choose another'
    const real = async (path: string): Promise<string> => realpath(path).catch(() => path)
    const [a, b] = [await real(from), await real(root)]
    if (a === b || a.startsWith(b + sep) || b.startsWith(a + sep)) return 'that is the event folder itself, not a backup of it'
    for (const folder of await RestoreCommand.entries(from)) {
      if ((await RestoreCommand.entries(`${from}/${folder}`)).some((f) => f.endsWith('.jsonl') || f.endsWith('.jsonl.gz'))) return null
    }
    return 'that folder is not a backup: it holds no project folders with event logs'
  }

  private static async entries(dir: string): Promise<string[]> {
    try {
      return await readdir(dir)
    } catch {
      return []
    }
  }
}
