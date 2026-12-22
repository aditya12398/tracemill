import type { FileStore } from '../../hooks/process/file-store'

/** one small file written in order: a progress line never lands after the final one, and only the newest waiting one is written */
export class StatusFile {
  private busy: Promise<void> = Promise.resolve()
  private waiting: string | null = null

  constructor(private readonly files: FileStore, private readonly path: string) {}

  /** writes when it can, without being waited for; a failure is dropped, the next write says the same and more */
  progress(text: string): void {
    const idle = this.waiting === null
    this.waiting = text
    if (!idle) return
    this.busy = this.busy.then(async () => {
      const next = this.waiting
      this.waiting = null
      if (next !== null) await this.files.write(this.path, next)
    }).catch(() => undefined)
  }

  /** drops progress still waiting, lets a write under way end, then writes this */
  async write(text: string): Promise<void> {
    this.waiting = null
    await this.busy
    await this.files.write(this.path, text)
  }
}
