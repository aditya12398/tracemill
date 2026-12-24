import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { AGY_DEFAULT_MODEL } from '../../hooks/process/settings/judge-presets'
import type { SpawnFn } from './claude-caller'
import { JudgeRubric } from './judge-rubric'
import { JudgeText } from './judge-text'
import { JudgeUnavailable } from './judge-unavailable'
import type { ModelCaller } from './model-caller'

const MAX_OUT = 1_000_000
const AUTH = /log ?in|logged in|auth|credential|sign in/i

/** Asks the user's own Antigravity CLI (`agy -p`) non-interactively. Prompt goes in on stdin only. */
export class AgyCaller implements ModelCaller {
  private readonly bin: string
  private readonly spawn: SpawnFn
  private readonly timeoutMs: number
  private readonly cwd: string
  private readonly modelName: string

  constructor(options: { bin?: string; model?: string; spawn?: SpawnFn; timeoutMs?: number; cwd?: string } = {}) {
    this.bin = options.bin ?? 'agy'
    this.modelName = options.model ?? AGY_DEFAULT_MODEL
    this.spawn = options.spawn ?? Bun.spawn
    this.timeoutMs = options.timeoutMs ?? 60000
    this.cwd = options.cwd ?? join(tmpdir(), 'tracemill-judge-agy')
  }

  static async available(spawn: SpawnFn = Bun.spawn): Promise<boolean> {
    try {
      const proc = spawn(['agy', '--help'], { stdout: 'ignore', stderr: 'ignore', stdin: 'ignore' })
      let timer: ReturnType<typeof setTimeout> | undefined
      const slow = new Promise<number>((resolve) => { timer = setTimeout(() => resolve(-1), 5000) })
      const code = await Promise.race([proc.exited, slow])
      clearTimeout(timer)
      if (code === -1) proc.kill()
      return code === 0
    } catch {
      return false
    }
  }

  async complete(prompt: string, opts: { model: 'haiku' | 'sonnet'; maxTokens: number; system?: string }): Promise<{ text: string; tokens: number }> {
    mkdirSync(this.cwd, { recursive: true, mode: 0o700 })
    const timeoutSec = Math.max(10, Math.round(this.timeoutMs / 1000))
    const argv = [
      this.bin, '-p', '--model', this.modelName, '--output-format', 'json',
      '--disable-slash-commands', '--no-server', '--print-timeout', `${timeoutSec}s`,
    ]
    const payload = `${opts.system ?? JudgeRubric.SYSTEM}\n\n${prompt}`
    let proc: ReturnType<SpawnFn>
    try {
      proc = this.spawn(argv, { stdin: new Blob([payload]), stdout: 'pipe', stderr: 'pipe', cwd: this.cwd, env: { ...process.env, TRACEMILL_JUDGE: '1' } })
    } catch (e) {
      if ((e as { code?: string }).code === 'ENOENT') throw new JudgeUnavailable('the agy command was not found on this machine')
      throw new JudgeUnavailable(`agy could not be started: ${JudgeText.clean(e instanceof Error ? e.message : String(e))}`)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const slow = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), this.timeoutMs) })
    const work = Promise.all([
      new Response(proc.stdout as ReadableStream).text(),
      new Response(proc.stderr as ReadableStream).text(),
      proc.exited,
    ])
    let done: [string, string, number] | 'late'
    try {
      done = await Promise.race([work, slow])
    } catch (e) {
      if ((e as { code?: string }).code === 'ENOENT') throw new JudgeUnavailable('the agy command was not found on this machine')
      throw e
    } finally {
      clearTimeout(timer)
    }
    if (done === 'late') {
      proc.kill()
      work.catch(() => {})
      throw new JudgeUnavailable(`agy did not answer within ${timeoutSec} seconds`)
    }
    const [out, err, code] = done
    if (code !== 0) {
      const msg = JudgeText.clean(err, 200)
      throw new JudgeUnavailable(AUTH.test(msg) ? 'agy is not signed in; run agy login first' : `agy failed: ${msg}`)
    }
    if (out.length > MAX_OUT) throw new Error('the judge reply was too large')
    return this.read(out, payload)
  }

  private read(out: string, prompt: string): { text: string; tokens: number } {
    let parsed: unknown
    try {
      parsed = JSON.parse(out)
    } catch {
      return { text: out, tokens: Math.ceil((prompt.length + out.length) / 4) }
    }
    const o = parsed as { result?: unknown; response?: unknown; text?: unknown; is_error?: unknown; usage?: Record<string, unknown> } | null
    if (typeof o !== 'object' || o === null) return { text: out, tokens: Math.ceil((prompt.length + out.length) / 4) }
    if (o.is_error === true) throw new JudgeUnavailable(JudgeText.clean(typeof o.result === 'string' ? o.result : 'agy reported an error'))
    const text = typeof o.result === 'string' ? o.result : typeof o.response === 'string' ? o.response : typeof o.text === 'string' ? o.text : null
    if (text === null) throw new Error('unexpected reply from agy')
    const u = o.usage ?? {}
    const n = (k: string) => (typeof u[k] === 'number' && Number.isFinite(u[k]) ? (u[k] as number) : 0)
    const tokens = n('input_tokens') + n('cache_read_tokens') + n('output_tokens')
    return { text, tokens: tokens > 0 ? tokens : Math.ceil((prompt.length + text.length) / 4) }
  }
}
