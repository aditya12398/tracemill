import { closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'

const WAIT_MS = 50
const GIVE_UP_MS = 10_000
/** writing the number takes no time: a lock without one for this long has no holder */
const EMPTY_MS = 5_000

/** one holder at a time across processes: the file is made only if it is not there, and one left by a dead process is taken over */
export class FileLock {
  static async hold<T>(path: string, work: () => Promise<T>, giveUpMs = GIVE_UP_MS): Promise<T> {
    const until = Date.now() + giveUpMs
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    while (!FileLock.take(path)) {
      if (Date.now() >= until) throw new Error(`another Tracemill command is using ${path}; try again when it is done`)
      await new Promise((r) => setTimeout(r, WAIT_MS))
    }
    try {
      return await work()
    } finally {
      rmSync(path, { force: true })
    }
  }

  private static take(path: string): boolean {
    try {
      const fd = openSync(path, 'wx', 0o600)
      writeSync(fd, String(process.pid))
      closeSync(fd)
      return true
    } catch (e) {
      if ((e as { code?: string }).code !== 'EEXIST') throw e
      if (FileLock.dead(path)) rmSync(path, { force: true })
      return false
    }
  }

  private static dead(path: string): boolean {
    let pid = 0
    let age = 0
    try {
      pid = Number(readFileSync(path, 'utf8'))
      age = Date.now() - statSync(path).mtimeMs
    } catch {
      return false
    }
    // just made, its number not written yet
    if (!Number.isInteger(pid) || pid <= 0) return age > EMPTY_MS
    try {
      process.kill(pid, 0)
      return false
    } catch (e) {
      return (e as { code?: string }).code === 'ESRCH'
    }
  }
}
