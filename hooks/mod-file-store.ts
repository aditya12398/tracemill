import type { FileStore } from './process/file-store'
import { EventLine } from './process/event'

/** The part of $.fs the store uses. */
export interface FsLike {
  read(path: string, options?: { offset?: number; length?: number }): Promise<unknown>
  write(path: string, data: string): Promise<unknown>
  stat(path: string, options?: { resolve?: boolean }): Promise<{ size: number; realPath?: string }>
  list(path?: string): Promise<{ name: string }[]>
}

const NOT_HERE = 'not supported in the mod'
const RANGE = 1048576

/** FileStore over $.fs. Appends are held in memory and written whole by flush(). */
export class ModFileStore implements FileStore {
  private readonly texts = new Map<string, string>()
  private readonly changed = new Set<string>()
  /** lines for a file that is there but could not be read yet */
  private readonly unread = new Map<string, string>()
  private readonly last = new Map<string, Promise<void>>()

  constructor(private readonly fs: FsLike) {}

  dirty(): boolean {
    return this.changed.size > 0
  }

  /** done when the files changed before the call are written; one that fails stays changed and does not hold up the others */
  async flush(): Promise<void> {
    const results = await Promise.allSettled([...this.changed].map((path) => this.inOrder(path, () => this.writeChanged(path))))
    const failed = results.find((r) => r.status === 'rejected')
    if (failed !== undefined) throw (failed as PromiseRejectedResult).reason
  }

  /** writes of one file go one after the other: each holds the whole text, so an older one must never land last */
  private inOrder(path: string, job: () => Promise<void>): Promise<void> {
    const run = (this.last.get(path) ?? Promise.resolve()).then(job)
    this.last.set(path, run.catch(() => undefined))
    return run
  }

  private async writeChanged(path: string): Promise<void> {
    if (!this.changed.has(path)) return
    const waiting = this.unread.get(path)
    if (waiting !== undefined) {
      const before = await this.existing(path)
      this.texts.set(path, before + this.unread.get(path)!)
      this.unread.delete(path)
    }
    const text = this.texts.get(path) ?? ''
    await this.fs.write(path, text)
    // a line added while the write was under way is still to be written
    if (this.texts.get(path) === text) this.changed.delete(path)
  }

  /** '' only when the file is not there; one that is there but cannot be read (the host refuses over 4 MiB) must not be written over */
  private async existing(path: string): Promise<string> {
    try {
      const text = String(await this.fs.read(path))
      // a crash can leave the last line without its end; what follows must not be glued to it
      return text === '' || text.endsWith('\n') || !path.endsWith('.jsonl') ? text : `${text}\n`
    } catch {
      if ((await this.onDisk(path)) > 0) throw new Error(`${path} is there but cannot be read, so nothing was written to it`)
      return ''
    }
  }

  async read(path: string): Promise<string | null> {
    const held = this.texts.get(path)
    if (held !== undefined) return held
    try {
      return String(await this.fs.read(path))
    } catch {
      return null
    }
  }

  async readFrom(path: string, byteOffset: number): Promise<string | null> {
    try {
      return String(await this.fs.read(path, { offset: byteOffset, length: RANGE }))
    } catch {
      return null
    }
  }

  async append(path: string, text: string): Promise<void> {
    let before = ''
    if (!this.texts.has(path) && !this.unread.has(path)) {
      try {
        before = await this.existing(path)
      } catch {
        // kept, and tried again by each flush
        if (!this.texts.has(path)) this.unread.set(path, this.unread.get(path) ?? '')
      }
    }
    // another append may have finished during that read
    if (this.unread.has(path)) this.unread.set(path, this.unread.get(path)! + text)
    else this.texts.set(path, (this.texts.get(path) ?? before) + text)
    this.changed.add(path)
  }

  write(path: string, text: string): Promise<void> {
    return this.inOrder(path, async () => {
      await this.fs.write(path, text)
      this.texts.set(path, text)
      this.unread.delete(path)
      this.changed.delete(path)
    })
  }

  async size(path: string): Promise<number> {
    const held = this.texts.get(path)
    if (held !== undefined) return EventLine.bytes(held)
    // lines that wait for the file to be readable will be in it too
    return (await this.onDisk(path)) + EventLine.bytes(this.unread.get(path) ?? '')
  }

  private async onDisk(path: string): Promise<number> {
    try {
      return (await this.fs.stat(path)).size
    } catch {
      return 0
    }
  }

  async list(dir: string): Promise<string[]> {
    try {
      return (await this.fs.list(dir)).map((e) => e.name)
    } catch {
      return []
    }
  }

  rename(): Promise<void> {
    return Promise.reject(new Error(NOT_HERE))
  }
  remove(): Promise<void> {
    return Promise.reject(new Error(NOT_HERE))
  }
  gzip(): Promise<void> {
    return Promise.reject(new Error(NOT_HERE))
  }
  readGz(): Promise<string | null> {
    return Promise.reject(new Error(NOT_HERE))
  }
}
