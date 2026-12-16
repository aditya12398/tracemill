import type { FileStore } from '../file-store'

const GZ = 'GZ:'

export class MemoryFileStore implements FileStore {
  private readonly files = new Map<string, string>()
  private failing = false

  fail(next: boolean): void {
    this.failing = next
  }

  async read(path: string): Promise<string | null> {
    this.check()
    return this.files.get(path) ?? null
  }

  async readFrom(path: string, byteOffset: number): Promise<string | null> {
    this.check()
    const text = this.files.get(path)
    if (text === undefined) return null
    return new TextDecoder().decode(new TextEncoder().encode(text).slice(byteOffset))
  }

  async append(path: string, text: string): Promise<void> {
    this.check()
    this.files.set(path, (this.files.get(path) ?? '') + text)
  }

  async write(path: string, text: string): Promise<void> {
    this.check()
    this.files.set(path, text)
  }

  async size(path: string): Promise<number> {
    this.check()
    const text = this.files.get(path)
    return text === undefined ? 0 : new TextEncoder().encode(text).length
  }

  async list(dir: string): Promise<string[]> {
    this.check()
    const prefix = `${dir}/`
    const names = new Set<string>()
    for (const path of this.files.keys()) {
      if (path.startsWith(prefix)) names.add(path.slice(prefix.length).split('/')[0])
    }
    return [...names]
  }

  async rename(from: string, to: string): Promise<void> {
    this.check()
    const text = this.files.get(from)
    if (text === undefined) throw new Error(`no such file: ${from}`)
    this.files.set(to, text)
    this.files.delete(from)
  }

  async remove(path: string): Promise<void> {
    this.check()
    this.files.delete(path)
  }

  async gzip(from: string, to: string): Promise<void> {
    this.check()
    const text = this.files.get(from)
    if (text === undefined) throw new Error(`no such file: ${from}`)
    this.files.set(to, GZ + text)
    this.files.delete(from)
  }

  async readGz(path: string): Promise<string | null> {
    this.check()
    const text = this.files.get(path)
    if (text === undefined) return null
    return text.startsWith(GZ) ? text.slice(GZ.length) : text
  }

  private check(): void {
    if (this.failing) throw new Error('store unavailable')
  }
}
