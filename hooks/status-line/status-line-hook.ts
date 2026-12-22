import { FrictionTail } from './friction-tail'
import { HotspotRankCache } from './hotspot-rank-cache'
import { StatusLineModel } from './status-line-model'
import type { StatusLineHost } from './status-line-host'

const BUDGET_MS = 50

/** adds the friction count and the hotspot rank of the current file to the status line; never throws, never waits long */
export class StatusLineHook {
  private lastFile: string | null = null
  private readonly tail: FrictionTail

  constructor(private readonly host: StatusLineHost) {
    const folder = (): string => host.caseFolder()
    const session = (): string => host.sessionId()
    this.tail = new FrictionTail(host, () => (folder() === '' || session() === '' ? '' : `${this.home}/.claude/pipeline/events/${folder()}/${session()}.jsonl`))
  }

  private home = ''

  onFile(path: string): void {
    if (typeof path === 'string' && path !== '') this.lastFile = path
  }

  async compose(existing: string | null, maxRows: number): Promise<string | null> {
    if (maxRows <= 0) return existing
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const text = await Promise.race([
        this.text(),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), BUDGET_MS) }),
      ])
      if (text === null) return existing
      if (existing === null || existing === '') return text
      return maxRows >= 2 ? `${existing}\n${text}` : `${existing} · ${text}`
    } catch {
      return existing
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  private async text(): Promise<string> {
    if (this.home === '') this.home = await this.host.home()
    const folder = this.host.caseFolder()
    const cache = folder === '' ? null : this.rankCache(folder)
    const view = StatusLineModel.view({
      recorderOn: this.host.isRecording(),
      friction: await this.tail.count(),
      file: this.lastFile,
      cache: cache === null ? { kind: 'missing' } : await cache.lookup(this.lastFile),
    })
    return view.text + (view.state === 'recorder-off' || cache === null ? '' : await cache.notice())
  }

  private caches = new Map<string, HotspotRankCache>()

  private rankCache(folder: string): HotspotRankCache {
    let c = this.caches.get(folder)
    if (c === undefined) this.caches.set(folder, (c = new HotspotRankCache(this.host, `${this.home}/.claude/pipeline/hotspot-ranks/${folder}.json`)))
    return c
  }
}
