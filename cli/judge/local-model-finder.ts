import { LocalModelAllowlist } from '../../hooks/process/settings/local-model-allowlist'
import type { FetchFn } from './openai-caller'

export interface FoundModel { url: string; model: string; display: string }

const SERVERS = ['http://127.0.0.1:11434/v1', 'http://127.0.0.1:1234/v1']

/** looks for an allowlisted judge model on the usual local servers (Ollama, LM Studio); loopback only, never throws */
export class LocalModelFinder {
  private readonly fetchFn: FetchFn

  constructor(fetchFn?: FetchFn) {
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init))
  }

  async find(): Promise<FoundModel | null> {
    for (const url of SERVERS) {
      try {
        const res = await this.fetchFn(`${url}/models`, { redirect: 'error', signal: AbortSignal.timeout(1000) })
        if (!res.ok) continue
        const body = (await res.json()) as { data?: { id?: unknown }[] }
        for (const m of Array.isArray(body?.data) ? body.data : []) {
          if (typeof m?.id !== 'string') continue
          const display = LocalModelAllowlist.match(m.id)
          if (display !== null) return { url, model: m.id, display }
        }
      } catch {
        // refused, timeout or bad JSON: try the next server
      }
    }
    return null
  }
}
