import { JEV_JUDGE } from '../../hooks/process/settings/judge-presets'
import { JudgeUnavailable } from './judge-unavailable'
import type { FetchFn } from './openai-caller'

/** one question with a closed set of answers: answer name -> when it applies */
export interface JevQuestion { type: 'choice'; instructions: string; criteria: Record<string, string> }
export interface JevAnswer { choice: string; confidence: number }
/** answers by question name; null where the reply held no well-formed answer from the question's own set */
export interface JevReply { answers: Record<string, JevAnswer | null>; tokens: number }

const MAX_BODY = 1_000_000
/** waits before the second and third try */
const WAITS_MS = [1000, 4000]
/** a service that asks for a longer pause than this is not waited for */
const MAX_WAIT_MS = 20_000
const BUSY = new Set([429, 529])
/** the service took the call but not this question: only this one is lost */
const REFUSED = new Set([400, 413, 415, 422])

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Asks TypeSafe's decision service at its one fixed https address. The key is read from the named environment variable at call time and goes only into the header. */
export class JevCaller {
  private readonly fetchFn: FetchFn
  private readonly wait: (ms: number) => Promise<void>

  constructor(private readonly options: {
    model: string; keyEnv: string; env: Record<string, string | undefined>
    fetch?: FetchFn; timeoutMs?: number; wait?: (ms: number) => Promise<void>
  }) {
    this.fetchFn = options.fetch ?? ((url, init) => fetch(url, init))
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  async ask(state: Obj, questions: Record<string, JevQuestion>): Promise<JevReply> {
    const key = this.options.env[this.options.keyEnv]
    if (key === undefined || key === '') throw new JudgeUnavailable(`the environment variable ${this.options.keyEnv} is not set`)
    const body = JSON.stringify({ model: this.options.model, state, questions })
    for (let attempt = 0; ; attempt++) {
      const res = await this.send(body, key)
      if (res.ok) return JevCaller.read(await JevCaller.text(res), body, questions)
      void res.body?.cancel().catch(() => {})
      if (res.status === 401) throw new JudgeUnavailable(`the judge service refused the key (401); check the environment variable ${this.options.keyEnv}`)
      if (REFUSED.has(res.status)) throw new Error(`the judge service refused this question (${res.status})`)
      const pause = BUSY.has(res.status) && attempt < WAITS_MS.length ? JevCaller.pause(res, WAITS_MS[attempt]!) : null
      if (pause === null) throw new JudgeUnavailable(`the judge service answered ${res.status}`)
      await this.wait(pause)
    }
  }

  private async send(body: string, key: string): Promise<Response> {
    try {
      return await this.fetchFn(JEV_JUDGE.url, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body,
        redirect: 'error', signal: AbortSignal.timeout(this.options.timeoutMs ?? 30000),
      })
    } catch {
      // the error's own text may hold the request, so it is not repeated
      throw new JudgeUnavailable(JevCaller.unreachable())
    }
  }

  private static async text(res: Response): Promise<string> {
    let raw: string
    try {
      raw = await res.text()
    } catch {
      throw new JudgeUnavailable(JevCaller.unreachable())
    }
    if (raw.length > MAX_BODY) throw new Error('the judge reply was too large')
    return raw
  }

  /** how long to wait before the next try; null when the service asks for longer than is worth waiting */
  private static pause(res: Response, usual: number): number | null {
    const asked = res.headers.get('retry-after')
    if (asked === null || !/^\d{1,9}$/.test(asked.trim())) return usual
    const ms = Number(asked) * 1000
    return ms > MAX_WAIT_MS ? null : Math.max(ms, usual)
  }

  private static read(raw: string, body: string, questions: Record<string, JevQuestion>): JevReply {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
    if (!isObj(parsed) || !isObj(parsed.answers)) throw new Error('unexpected reply from the judge service')
    const given = parsed.answers
    const answers: Record<string, JevAnswer | null> = {}
    for (const [name, q] of Object.entries(questions)) answers[name] = JevCaller.answer(Object.hasOwn(given, name) ? given[name] : null, q)
    return { answers, tokens: JevCaller.tokens(parsed.usage, body, raw) }
  }

  private static answer(v: unknown, q: JevQuestion): JevAnswer | null {
    if (!isObj(v) || v.type !== 'choice' || typeof v.choice !== 'string' || !Object.hasOwn(q.criteria, v.choice)) return null
    const c = v.confidence
    return typeof c === 'number' && c >= 0 && c <= 1 ? { choice: v.choice, confidence: c } : null
  }

  /** the service's own count; without a usable one an estimate, so a wrong count cannot make the budget endless */
  private static tokens(usage: unknown, body: string, raw: string): number {
    const u = isObj(usage) ? usage : {}
    const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
    const input = n(u.input_tokens)
    const output = n(u.output_tokens)
    return input !== null && output !== null && input + output > 0 ? Math.round(input + output) : Math.ceil((body.length + raw.length) / 4)
  }

  private static unreachable(): string {
    return `could not reach ${new URL(JEV_JUDGE.url).host}`
  }
}
