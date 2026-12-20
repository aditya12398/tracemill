import type { StatusLineHost } from './status-line-host'
import type { RankLookup } from './status-view'

const REREAD_MS = 5000
const MAX_BYTES = 2_097_152

/** reads the small rank file the CLI writes; at most every 5 seconds */
export class HotspotRankCache {
  private loadedAt = -Infinity
  private loaded: { kind: 'missing' } | { kind: 'unreadable' } | { kind: 'ok'; ranked: number; files: Record<string, unknown> } = { kind: 'missing' }

  constructor(private readonly host: StatusLineHost, private readonly path: string) {}

  async lookup(file: string | null): Promise<RankLookup> {
    const now = await this.host.now()
    if (now - this.loadedAt >= REREAD_MS) {
      this.loadedAt = now
      this.loaded = await this.load()
    }
    const c = this.loaded
    if (c.kind !== 'ok') return c
    return { kind: 'ok', ranked: c.ranked, entry: file === null ? null : HotspotRankCache.entry(c.files, file) }
  }

  private async load(): Promise<HotspotRankCache['loaded']> {
    let size: number
    try {
      size = (await this.host.fs.stat(this.path)).size
    } catch {
      return { kind: 'missing' }
    }
    if (!(size > 0)) return { kind: 'missing' }
    if (size > MAX_BYTES) return { kind: 'unreadable' }
    try {
      const json = JSON.parse(String(await this.host.fs.read(this.path)))
      const ok = json !== null && typeof json === 'object' && json.v === 1 && typeof json.ranked === 'number'
        && json.files !== null && typeof json.files === 'object' && !Array.isArray(json.files)
      return ok ? { kind: 'ok', ranked: json.ranked, files: json.files } : { kind: 'unreadable' }
    } catch {
      return { kind: 'unreadable' }
    }
  }

  private static entry(files: Record<string, unknown>, file: string): { rank: number | null; low: boolean } | null {
    if (!Object.hasOwn(files, file)) return null
    const e = files[file] as { rank?: unknown; low?: unknown } | null
    if (e === null || typeof e !== 'object') return null
    return { rank: typeof e.rank === 'number' ? e.rank : null, low: e.low === true }
  }
}
