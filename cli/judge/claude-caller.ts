import { ClaudeBinary } from './claude-binary'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { JudgeRubric } from './judge-rubric'
import { JudgeText } from './judge-text'
import { JudgeUnavailable } from './judge-unavailable'
import type { ModelCaller } from './model-caller'

export type SpawnFn = typeof Bun.spawn

const MAX_OUT = 1_000_000
const AUTH = /log ?in|logged in|auth|credential/i

/** Asks the user's own Claude (`claude -p`) with everything that costs tokens switched off. The prompt goes in on stdin only. */
export class ClaudeCaller implements ModelCaller {
  private readonly bin: string
  private readonly spawn: SpawnFn
  private readonly timeoutMs: number
  private readonly cwd: string

  constructor(options: { bin?: string; spawn?: SpawnFn; timeoutMs?: number; cwd?: string } = {}) {
    this.bin = options.bin ?? new ClaudeBinary().path()
    this.spawn = options.spawn ?? Bun.spawn
    this.timeoutMs = options.timeoutMs ?? 60000
    this.cwd = options.cwd ?? join(tmpdir(), 'tracemill-judge')
  }

  static async available(spawn: SpawnFn = Bun.spawn): Promise<boolean> {
    try {
      const proc = spawn([new ClaudeBinary().path(), '--version'], { stdout: 'ignore', stderr: 'ignore', stdin: 'ignore' })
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
    const argv = [
      this.bin, '-p', '--model', opts.model, '--output-format', 'json', '--no-session-persistence', '--tools', '',
      '--disable-slash-commands', '--strict-mcp-config', '--setting-sources', '', '--system-prompt', opts.system ?? JudgeRubric.SYSTEM,
    ]
    let proc: ReturnType<SpawnFn>
    try {
      proc = this.spawn(argv, { stdin: new Blob([prompt]), stdout: 'pipe', stderr: 'pipe', cwd: this.cwd, env: { ...process.env, TRACEMILL_JUDGE: '1' } })
    } catch (e) {
      if ((e as { code?: string }).code === 'ENOENT') throw new JudgeUnavailable('the claude command was not found on this machine')
      throw new JudgeUnavailable(`claude could not be started: ${JudgeText.clean(e instanceof Error ? e.message : String(e))}`)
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
      if ((e as { code?: string }).code === 'ENOENT') throw new JudgeUnavailable('the claude command was not found on this machine')
      throw e
    } finally {
      clearTimeout(timer)
    }
    if (done === 'late') {
      proc.kill()
      work.catch(() => {})
      throw new JudgeUnavailable(`Claude did not answer within ${Math.round(this.timeoutMs / 1000)} seconds`)
    }
    const [out, err, code] = done
    if (code !== 0) {
      const msg = JudgeText.clean(err, 200)
      throw new JudgeUnavailable(AUTH.test(msg) ? 'Claude is not signed in; open claude once and sign in' : `claude failed: ${msg}`)
    }
    if (out.length > MAX_OUT) throw new Error('the judge reply was too large')
    return this.read(out, prompt)
  }

  private read(out: string, prompt: string): { text: string; tokens: number } {
    let parsed: unknown
    try {
      parsed = JSON.parse(out)
    } catch {
      return { text: out, tokens: Math.ceil((prompt.length + out.length) / 4) }
    }
    const o = parsed as { result?: unknown; is_error?: unknown; usage?: Record<string, unknown> } | null
    if (typeof o !== 'object' || o === null) return { text: out, tokens: Math.ceil((prompt.length + out.length) / 4) }
    if (o.is_error === true) throw new JudgeUnavailable(JudgeText.clean(typeof o.result === 'string' ? o.result : 'claude reported an error'))
    if (typeof o.result !== 'string') throw new Error('unexpected reply from claude')
    const u = o.usage ?? {}
    const n = (k: string) => (typeof u[k] === 'number' && Number.isFinite(u[k]) ? (u[k] as number) : 0)
    return { text: o.result, tokens: n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens') + n('output_tokens') }
  }
}
