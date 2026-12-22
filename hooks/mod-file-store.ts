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

  constructor(private readonly fs: FsLike) {}

  dirty(): boolean {
    return this.changed.size > 0
  }

  async flush(): Promise<void> {
    for (const path of [...this.changed]) {
      // cleared first: a line added while the write is under way is a new change
      this.changed.delete(path)
      try {
        await this.fs.write(path, this.texts.get(path) ?? '')
      } catch (err) {
        this.changed.add(path)
        throw err
      }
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
    const before = this.texts.get(path) ?? (await this.read(path)) ?? ''
    // another append may have finished during that read
    this.texts.set(path, (this.texts.get(path) ?? before) + text)
    this.changed.add(path)
  }

  async write(path: string, text: string): Promise<void> {
    await this.fs.write(path, text)
    this.texts.set(path, text)
    this.changed.delete(path)
  }

  async size(path: string): Promise<number> {
    const held = this.texts.get(path)
    if (held !== undefined) return EventLine.bytes(held)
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
