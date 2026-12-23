import { existsSync } from 'node:fs'
import { cp, readdir, realpath, rename, rm } from 'node:fs/promises'
import { sep } from 'node:path'

import { BackupCopier } from '../trajectory/backup-copier'
import { TrajectoryRebuild } from '../trajectory/trajectory-rebuild'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const OLD = '.before-restore'
const FRESH = '.restore'

/** rebuilds the database from the logs; with --logs, first puts a backup back as the logs */
export class RestoreCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const force = args.includes('--force')
    await RestoreCommand.putBack(env)
    const logs = new CliArgs(args.filter((a) => a !== '--force')).flag('--logs')
    if (logs !== undefined) {
      const code = await RestoreCommand.replaceLogs(logs, force, env)
      if (code !== 0) return code
    }
    const db = `${env.pipelineDir}/trajectories.db`
    for (const f of [db, `${db}-wal`, `${db}-shm`]) await rm(f, { force: true })
    return TrajectoryRebuild.run(env)
  }

  /** whether a restore was stopped in the middle of its swap, so the logs stand beside their place */
  static stopped(eventsRoot: string): boolean {
    return existsSync(`${eventsRoot}${OLD}`) && (existsSync(`${eventsRoot}${FRESH}`) || !existsSync(eventsRoot))
  }

  private static async putBack(env: CliEnv): Promise<void> {
    const root = await realpath(env.eventsRoot).catch(() => env.eventsRoot)
    const old = `${root}${OLD}`
    // the swap was done, only the tidying was not
    if (!RestoreCommand.stopped(root)) return void (await rm(old, { recursive: true, force: true }))
    for (const folder of await RestoreCommand.entries(root)) {
      // what a session wrote since the stop
      for (const name of await RestoreCommand.entries(`${root}/${folder}`)) {
        const text = name.endsWith('.jsonl') ? await env.files.read(`${root}/${folder}/${name}`) : null
        if (text !== null) await env.files.append(`${old}/${folder}/${name}`, text)
      }
    }
    await rm(root, { recursive: true, force: true })
    await rename(old, root)
    env.out('an earlier restore was stopped half way: the logs it had moved are back')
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
    const root = await realpath(env.eventsRoot).catch(() => env.eventsRoot)
    const [fresh, old] = [`${root}${FRESH}`, `${root}${OLD}`]
    await rm(fresh, { recursive: true, force: true })
    await cp(from, fresh, { recursive: true })
    await BackupCopier.lock(fresh)
    if (existsSync(root)) await rename(root, old)
    await rename(fresh, root)
    await rm(old, { recursive: true, force: true })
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
