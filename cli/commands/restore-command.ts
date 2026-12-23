import { existsSync, readlinkSync, realpathSync } from 'node:fs'
import { cp, readdir, realpath, rename, rm } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'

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
    const root = RestoreCommand.place(eventsRoot)
    return existsSync(`${root}${OLD}`) && (existsSync(`${root}${FRESH}`) || !existsSync(root))
  }

  /** where the logs really are, also when the folder is a link and what it leads to is not there now */
  private static place(eventsRoot: string): string {
    try {
      return realpathSync(eventsRoot)
    } catch {
      try {
        return resolve(dirname(eventsRoot), readlinkSync(eventsRoot))
      } catch {
        return eventsRoot
      }
    }
  }

  private static async putBack(env: CliEnv): Promise<void> {
    const root = RestoreCommand.place(env.eventsRoot)
    const old = `${root}${OLD}`
    if (!existsSync(old)) return
    if (!RestoreCommand.stopped(root)) {
      // the swap was done, the tidying was not: these are the logs it replaced
      const kept = await new BackupCopier(env.now).copy(old, `${env.pipelineDir}/backups`)
      env.out(`the logs an earlier restore replaced: ${kept.path}`)
      await rm(old, { recursive: true, force: true })
      return
    }
    await RestoreCommand.addTo(old, root, env)
    await rm(root, { recursive: true, force: true })
    await rename(old, root)
    env.out('an earlier restore was stopped half way: the logs it had moved are back')
  }

  /** puts what a session wrote in one folder at the end of the same logs in another */
  private static async addTo(to: string, from: string, env: CliEnv): Promise<void> {
    for (const folder of await RestoreCommand.entries(from)) {
      for (const name of await RestoreCommand.entries(`${from}/${folder}`)) {
        const text = name.endsWith('.jsonl') ? await env.files.read(`${from}/${folder}/${name}`) : null
        if (text !== null) await env.files.append(`${to}/${folder}/${name}`, text)
      }
    }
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
    let saved = 0
    const current = await RestoreCommand.entries(env.eventsRoot)
    if (current.length > 0) {
      if (!force) {
        env.err('the event folder is not empty; add --force to replace it')
        return 2
      }
      try {
        const kept = await new BackupCopier(env.now).copy(env.eventsRoot, `${env.pipelineDir}/backups`)
        saved = kept.bytes
        env.out(`backup: ${kept.path} (${kept.files} files, ${kept.bytes} bytes)`)
      } catch (e) {
        env.err(e instanceof Error ? e.message : String(e))
        return 1
      }
    }
    // copied beside the logs first, so the logs are gone only for the moment of the swap
    const root = RestoreCommand.place(env.eventsRoot)
    const [fresh, old] = [`${root}${FRESH}`, `${root}${OLD}`]
    await rm(fresh, { recursive: true, force: true })
    await cp(from, fresh, { recursive: true })
    await BackupCopier.lock(fresh)
    if (existsSync(root)) await rename(root, old)
    for (let i = 0; ; i++) {
      try {
        await rename(fresh, root)
        break
      } catch (e) {
        // a session wrote between the two steps and made the folder again: its lines go along
        if (i === 5 || !existsSync(root)) throw e
        await RestoreCommand.addTo(fresh, root, env)
        await rm(root, { recursive: true, force: true })
      }
    }
    if ((await BackupCopier.measure(old)).bytes !== saved) {
      // a session wrote after the backup was made
      const all = await new BackupCopier(env.now).copy(old, `${env.pipelineDir}/backups`)
      env.out(`a session was writing: the backup with its last lines is ${all.path}`)
    }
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
