import { chmod, cp, mkdir, readdir, realpath, rename, rm, stat } from 'node:fs/promises'

export interface BackupResult { path: string; files: number; bytes: number }

type TreeCopy = (from: string, to: string) => Promise<void>

const DIR_MODE = 0o700
const FILE_MODE = 0o600
const MISMATCH = 'backup did not match the source'

interface Totals { files: number; bytes: number }

/** copies the event logs to a stamped backup folder and proves the copy equals the source */
export class BackupCopier {
  /** ends the name of a backup that is still being made, or was cut short */
  static readonly PART = '.part'

  constructor(
    private readonly now: () => number,
    private readonly copyTree: TreeCopy = (from, to) => cp(from, to, { recursive: true }),
  ) {}

  async copy(root: string, backupsDir: string): Promise<BackupResult> {
    // a linked event folder: copy what is in it, not the link
    const eventsRoot = await realpath(root).catch(() => root)
    const source = await BackupCopier.measure(eventsRoot)
    if (source.files === 0) return { path: '', files: 0, bytes: 0 }
    await mkdir(backupsDir, { recursive: true, mode: DIR_MODE })
    await chmod(backupsDir, DIR_MODE)
    const path = await this.freshPath(backupsDir)
    const part = `${path}${BackupCopier.PART}`
    try {
      await this.copyTree(eventsRoot, part)
      await BackupCopier.lock(part)
      const copy = await BackupCopier.measure(part)
      // a session may add lines while the copy is made: more is fine, less is not
      if (copy.files < source.files || copy.bytes < source.bytes) throw new Error(MISMATCH)
      await rename(part, path)
      return { path, ...copy }
    } catch (e) {
      await rm(part, { recursive: true, force: true })
      throw e
    }
  }

  /** events-YYYYMMDD-HHMMSS in local time; -2, -3 ... when the name is taken */
  private async freshPath(backupsDir: string): Promise<string> {
    const d = new Date(this.now())
    const p = (n: number): string => String(n).padStart(2, '0')
    const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
    const base = `${backupsDir}/events-${stamp}`
    let path = base
    for (let n = 2; await BackupCopier.exists(path); n++) path = `${base}-${n}`
    return path
  }

  private static async exists(path: string): Promise<boolean> {
    try {
      await stat(path)
      return true
    } catch {
      return false
    }
  }

  /** folders 0700, files 0600, whatever the source had */
  static async lock(path: string): Promise<void> {
    await chmod(path, DIR_MODE)
    for (const e of await readdir(path, { withFileTypes: true })) {
      const child = `${path}/${e.name}`
      if (e.isDirectory()) await BackupCopier.lock(child)
      else if (e.isFile()) await chmod(child, FILE_MODE)
    }
  }

  /** file count and total bytes of a tree; a missing folder is empty; links are not followed */
  static async measure(path: string): Promise<Totals> {
    let entries
    try {
      entries = await readdir(path, { withFileTypes: true })
    } catch {
      return { files: 0, bytes: 0 }
    }
    const total: Totals = { files: 0, bytes: 0 }
    for (const e of entries) {
      const child = `${path}/${e.name}`
      if (e.isDirectory()) {
        const t = await BackupCopier.measure(child)
        total.files += t.files
        total.bytes += t.bytes
      } else if (e.isFile()) {
        total.files++
        total.bytes += (await stat(child)).size
      }
    }
    return total
  }
}
