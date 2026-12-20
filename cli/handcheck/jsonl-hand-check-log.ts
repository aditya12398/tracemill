import type { FileStore } from '../../hooks/process/file-store'
import type { HandCheckLog } from './hand-check-log'
import type { HandCheckResult } from './hand-check-types'

export class JsonlHandCheckLog implements HandCheckLog {
  constructor(private readonly files: FileStore, private readonly path: string) {}

  async record(result: HandCheckResult): Promise<void> {
    await this.files.append(this.path, JSON.stringify(result) + '\n')
  }

  async latest(detector: string): Promise<HandCheckResult | null> {
    return (await this.newest()).get(detector) ?? null
  }

  async all(): Promise<HandCheckResult[]> {
    return [...(await this.newest()).values()].sort((a, b) => (a.detector < b.detector ? -1 : a.detector > b.detector ? 1 : 0))
  }

  async passes(detector: string): Promise<boolean> {
    return (await this.latest(detector))?.verdict === 'pass'
  }

  /** newest result per detector; malformed lines are skipped */
  private async newest(): Promise<Map<string, HandCheckResult>> {
    const text = (await this.files.read(this.path)) ?? ''
    const map = new Map<string, HandCheckResult>()
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      let parsed: any
      try {
        parsed = JSON.parse(line)
      } catch {
        continue
      }
      if (parsed === null || typeof parsed !== 'object' || typeof parsed.detector !== 'string' || typeof parsed.verdict !== 'string') continue
      map.set(parsed.detector, parsed as HandCheckResult)
    }
    return map
  }
}
