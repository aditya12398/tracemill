import { EventLine } from '../process/event'
import type { StatusLineHost } from './status-line-host'

const CHUNK = 1_048_576
const CALL_CAP = 8 * 1_048_576
const encoder = new TextEncoder()

/** counts friction events in the session log, reading only what was appended since the last call */
export class FrictionTail {
  private path = ''
  private offset = 0
  private total: number | null = null
  private busy = false

  constructor(private readonly host: StatusLineHost, private readonly logPath: () => string) {}

  async count(): Promise<number | null> {
    if (this.busy) return this.total
    this.busy = true
    try {
      await this.advance()
    } catch {
      /* keep the last count */
    } finally {
      this.busy = false
    }
    return this.total
  }

  private async advance(): Promise<void> {
    const path = this.logPath()
    if (path === '') return
    if (path !== this.path) {
      this.path = path
      this.offset = 0
      this.total = null
    }
    let size: number
    try {
      size = (await this.host.fs.stat(path)).size
    } catch {
      // no log yet: zero while the recorder runs and nothing was ever read
      if (this.total === null && this.host.isRecording()) this.total = 0
      return
    }
    if (size < this.offset) {
      this.offset = 0
      this.total = 0
    }
    let seen = this.total ?? 0
    let budget = CALL_CAP
    while (this.offset < size && budget > 0) {
      const length = Math.min(CHUNK, size - this.offset, budget)
      const text = String(await this.host.fs.read(path, { offset: this.offset, length }))
      const end = text.lastIndexOf('\n')
      if (end < 0) {
        if (length < CHUNK) break // a partial line: wait for the rest
        this.offset += length // a line longer than a chunk: drop it
        budget -= length
        continue
      }
      const whole = text.slice(0, end + 1)
      for (const line of whole.split('\n')) {
        if (line !== '' && EventLine.parse(line)?.event_type === 'friction') seen++
      }
      const used = encoder.encode(whole).length
      this.offset += used
      budget -= used
      this.total = seen
    }
    this.total = seen
  }
}
