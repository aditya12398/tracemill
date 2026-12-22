import { FrictionTail } from './friction-tail'
import type { StatusLineHost } from './status-line-host'

/** friction events of a session over every part of its log; an earlier part may still grow, so each keeps its own tail */
export class FrictionCount {
  private tails: FrictionTail[] = []
  private log = ''
  private running: Promise<number | null> | null = null

  /** `logPath`: the log without its `.jsonl`; '' until it is known */
  constructor(private readonly host: StatusLineHost, private readonly logPath: () => string) {}

  /** null when a part has never been read; a call during another shares its answer, since the status line may draw again before a slow count ends */
  count(): Promise<number | null> {
    this.running ??= this.sum().finally(() => { this.running = null })
    return this.running
  }

  private async sum(): Promise<number | null> {
    const log = this.logPath()
    if (log === '') return null
    if (log !== this.log) {
      this.log = log
      this.tails = [new FrictionTail(this.host, () => `${log}.jsonl`)]
    }
    const tails = this.tails
    for (;;) {
      const next = `${log}.part${tails.length + 1}.jsonl`
      if (!(await this.exists(next))) break
      tails.push(new FrictionTail(this.host, () => next))
    }
    let sum = 0
    for (const tail of tails) {
      const n = await tail.count()
      if (n === null) return null
      sum += n
    }
    return sum
  }

  private async exists(path: string): Promise<boolean> {
    try {
      await this.host.fs.stat(path)
      return true
    } catch {
      return false
    }
  }
}
