import { randomBytes } from 'node:crypto'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import type { FileStore } from '../../hooks/process/file-store'
import { Redactor } from '../../hooks/process/redactor'
import { ConfigError } from '../../hooks/process/settings/config-error'
import type { ConfigSet } from '../../hooks/process/settings/config-key'
import { ConfigKeys } from '../../hooks/process/settings/config-keys'
import { JudgeSentData } from '../../hooks/process/settings/judge-sent-data'
import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { SendRefusal } from '../../hooks/process/settings/send-refusal'
import type { ConfigRequest, ConfigResult, ConfigWriter } from './config-writer'

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Changes process-config.json one allowed setting at a time: validate, read the raw file, write a temp file, rename it over the target. Never writes a key. */
export class AtomicConfigWriter implements ConfigWriter {
  /** cliCommand: the text that starts a terminal command, e.g. `bun /abs/cli/main.ts` */
  constructor(private readonly files: FileStore, private readonly path: string, private readonly cliCommand: string) {}

  async apply(request: ConfigRequest): Promise<ConfigResult> {
    let plan
    try {
      plan = ConfigKeys.plan(request.key, request.args, request.options)
    } catch (e) {
      if (e instanceof ConfigError) return AtomicConfigWriter.refuse(e.message)
      throw e
    }
    let prefix = ''
    if (plan.send !== null) {
      if (request.via === 'slash') return AtomicConfigWriter.refuse(SendRefusal.viaSlash(this.cliCommand, request.key, request.args, request.options, plan.send))
      if (!request.confirmSendData) return AtomicConfigWriter.refuse(SendRefusal.needsFlag(plan.send))
      prefix = `${SendRefusal.notice(plan.send)}\n`
    }
    const old = await this.read()
    if (old === 'invalid') return AtomicConfigWriter.refuse(`${this.path} is not valid JSON, so nothing was changed. Fix it or delete it first.`)
    const next = structuredClone(old.data)
    for (const s of plan.sets) AtomicConfigWriter.assign(next, s)
    if (JSON.stringify(next) === JSON.stringify(old.data) && old.text !== null) {
      return { ok: true, changed: false, message: `${plan.summary} was already set.` }
    }
    const failed = await this.write(old.text, `${JSON.stringify(next, null, 2)}\n`)
    if (failed !== null) return { ok: false, changed: false, message: failed }
    const tail = request.key.startsWith('judge') ? ' Takes effect at the next build; no restart needed.' : ''
    return { ok: true, changed: true, message: `${prefix}Set ${plan.summary}.${tail}` }
  }

  async show(key: string | null): Promise<string[]> {
    const names = key === null ? ConfigKeys.names() : [key]
    if (key !== null && ConfigKeys.find(key) === null) {
      try { ConfigKeys.plan(key, [], {}) } catch (e) { return [(e as Error).message] }
    }
    const read = await this.read().catch(() => 'invalid' as const)
    const data = read === 'invalid' ? {} : read.data
    const lines = read === 'invalid' ? ['config file is not valid JSON; showing defaults'] : []
    for (const name of names) lines.push(AtomicConfigWriter.line(name, data))
    if (key === 'judge') {
      const kind = JudgeSettingsReader.from(data.judge).kind
      if (kind !== null && kind !== 'off') lines.push(`What it reads${kind === 'local' ? ', on this machine' : ''}: ${JudgeSentData.text()} Turn it off: ${this.cliCommand} config judge off`)
    }
    return lines
  }

  private static line(name: string, data: Obj): string {
    const [head, ...rest] = name.split('.')
    if (name === 'judge') {
      const kind = JudgeSettingsReader.from(data.judge).kind
      return kind === null ? 'judge (not set)' : `judge ${kind} (set)`
    }
    if (name === 'judge.allow') {
      // stored as judge.sendConsent; only claude and agy are set through this key
      const yes = JudgeSettingsReader.from(data.judge).sendConsent
      return yes === 'claude' || yes === 'agy' ? `judge.allow ${yes} (set)` : 'judge.allow none (default)'
    }
    const block = data[head]
    const v = isObj(block) && Object.hasOwn(block, rest[0]) ? block[rest[0]] : undefined
    const fixed = v !== undefined && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') && v !== '' ? v : undefined
    if (fixed !== undefined) return `${name} ${fixed} (set)`
    if (name === 'judge.budgetTokens') return `${name} ${JudgeSettingsReader.DEFAULT_BUDGET} (default)`
    if (head === 'judge') return `${name} (not set)`
    const dflt = (DEFAULT_CONFIG as unknown as Record<string, Record<string, unknown>>)[head]
    const field = rest[0] === 'too_few' ? 'tooFew' : rest[0]
    return `${name} ${String(dflt[field])} (default)`
  }

  private async read(): Promise<{ data: Obj; text: string | null } | 'invalid'> {
    const text = await this.files.read(this.path)
    if (text === null || text.trim() === '') return { data: {}, text: text === null ? null : text }
    try {
      const parsed: unknown = JSON.parse(text)
      return isObj(parsed) ? { data: parsed, text } : 'invalid'
    } catch {
      return 'invalid'
    }
  }

  /** the paths come only from the key table, so no `__proto__` can be set */
  private static assign(target: Obj, set: ConfigSet): void {
    let at = target
    for (const part of set.path.slice(0, -1)) {
      if (!Object.hasOwn(at, part) || !isObj(at[part])) at[part] = {}
      at = at[part] as Obj
    }
    at[set.path[set.path.length - 1]] = set.value
  }

  /** null when written, else the message */
  private async write(oldText: string | null, text: string): Promise<string | null> {
    const temp = `${this.path}.tmp-${process.pid}-${randomBytes(3).toString('hex')}`
    try {
      await this.files.write(temp, text)
      if (oldText !== null) await this.files.write(`${this.path}.bak`, oldText)
      await this.files.rename(temp, this.path)
      return null
    } catch (e) {
      await this.files.remove(temp).catch(() => undefined)
      return `Could not write ${this.path}: ${Redactor.text(e instanceof Error ? e.message : String(e))}. Nothing was changed.`
    }
  }

  private static refuse(message: string): ConfigResult {
    return { ok: false, changed: false, message }
  }
}
