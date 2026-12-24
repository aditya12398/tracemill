import { JudgeRubric } from './judge-rubric'
import { JudgeUnavailable } from './judge-unavailable'
import type { ModelCaller } from './model-caller'

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>

const MAX_BODY = 1_000_000

/** Asks an OpenAI-compatible chat service. The key is read from the named environment variable at call time and goes only into the header. */
export class OpenAiCaller implements ModelCaller {
  private readonly baseUrl: string
  private readonly fetchFn: FetchFn

  constructor(private readonly options: {
    baseUrl: string; model: string; keyEnv: string | null; env: Record<string, string | undefined>; fetch?: FetchFn; timeoutMs?: number
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.fetchFn = options.fetch ?? ((url, init) => fetch(url, init))
  }

  async complete(prompt: string, opts: { model: 'haiku' | 'sonnet'; maxTokens: number; system?: string }): Promise<{ text: string; tokens: number }> {
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (this.options.keyEnv !== null) {
      const key = this.options.env[this.options.keyEnv]
      if (key === undefined || key === '') throw new JudgeUnavailable(`the environment variable ${this.options.keyEnv} is not set`)
      headers.authorization = `Bearer ${key}`
    }
    const body = JSON.stringify({
      model: this.options.model,
      messages: [{ role: 'system', content: opts.system ?? JudgeRubric.SYSTEM }, { role: 'user', content: prompt }],
      max_tokens: opts.maxTokens,
      temperature: 0,
    })
    let res: Response
    try {
      res = await this.fetchFn(`${this.baseUrl}/chat/completions`, {
        method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(this.options.timeoutMs ?? 30000),
      })
    } catch {
      throw new JudgeUnavailable(`could not reach ${this.host()}`)
    }
    if (!res.ok) {
      void res.body?.cancel().catch(() => {})
      throw new JudgeUnavailable(`the judge service answered ${res.status}`)
    }
    let raw: string
    try {
      raw = await res.text()
    } catch {
      throw new JudgeUnavailable(`could not reach ${this.host()}`)
    }
    if (raw.length > MAX_BODY) throw new Error('the judge reply was too large')
    let parsed: { choices?: { message?: { content?: unknown } }[]; usage?: { total_tokens?: unknown } } | null
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new Error('unexpected reply from the judge service')
    }
    const text = parsed?.choices?.[0]?.message?.content
    if (typeof text !== 'string') throw new Error('unexpected reply from the judge service')
    const t = parsed?.usage?.total_tokens
    return { text, tokens: typeof t === 'number' && Number.isFinite(t) ? t : Math.ceil((prompt.length + text.length) / 4) }
  }

  private host(): string {
    try {
      return new URL(this.baseUrl).host
    } catch {
      return 'the judge service'
    }
  }
}
