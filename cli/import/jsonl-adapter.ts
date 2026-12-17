import { EventLine } from '../../hooks/process/event'
import type { Actor, ContextLossKind, EventType, Outcome, ReadEvent, Tokens } from '../../hooks/process/event'
import { Harness } from '../../hooks/process/harness'
import type { PromptTagger } from '../../hooks/process/prompt-tagger'
import { Redactor } from '../../hooks/process/redactor'
import type { Adapted, HarnessAdapter } from './harness-adapter'

const LINE_MAX_BYTES = 1024 * 1024
const INTENT_MAX = 200
const PATH_MAX = 10
const PATH_CHARS = 300
const WORD_MAX = 60
const AMOUNT_MAX = 1e12
/** 1 January 2100: later than any real log, and well inside what a Date can hold */
const TS_MAX = 4102444800000
const SESSION = /^[A-Za-z0-9_-]{1,80}$/
const MODEL = /^[A-Za-z0-9._:/-]{1,80}$/
const COMMIT = /^[0-9a-f]{4,40}$/
const AGENT = /^[A-Za-z0-9_-]{1,80}$/
const TOOL = /^[A-Za-z0-9_.:-]{1,60}$/
const KNOWN_TOOLS = new Map([['bash', 'Bash'], ['edit', 'Edit'], ['read', 'Read'], ['write', 'Write']])
const TYPES = new Map<string, EventType>([
  ['prompt', 'user_prompt'],
  ['model_turn', 'model_turn'],
  ['tool_call', 'tool_call'],
  ['commit', 'commit'],
  ['context_loss', 'context_loss'],
  ['agent_spawn', 'agent_spawn'],
  ['agent_return', 'agent_return'],
])

interface Line {
  harness: string
  sid: string
  ts: number
  type: string
  o: Record<string, unknown>
}

/** Reads normalized JSONL lines (see docs/import-format.md). Unusable lines are skipped and counted. */
export class JsonlAdapter implements HarnessAdapter {
  constructor(private readonly tagger: PromptTagger) {}

  read(text: string): Adapted {
    const sessions = new Map<string, ReadEvent[]>()
    const seen = new Map<string, number>()
    let lines = 0
    let skipped = 0
    for (const row of text.split('\n')) {
      if (row.trim() === '') continue
      lines++
      const line = JsonlAdapter.line(row)
      if (line === null) {
        skipped++
        continue
      }
      const key = `${line.sid}:${line.type}-${line.ts}`
      const n = seen.get(key) ?? 0
      seen.set(key, n + 1)
      const list = sessions.get(line.sid) ?? []
      list.push(this.event(line, `${key}-${n}`))
      sessions.set(line.sid, list)
    }
    return { sessions, lines, skipped }
  }

  private event(l: Line, id: string): ReadEvent {
    const o = l.o
    const type = TYPES.get(l.type) as EventType
    const tool = JsonlAdapter.tool(o.tool)
    const command = tool === 'Bash' && typeof o.command === 'string' ? o.command : ''
    const head = command === '' ? '' : JsonlAdapter.clean(EventLine.commandHead(command))
    const sub = command === '' ? '' : JsonlAdapter.clean(EventLine.commandSub(command))
    const text = typeof o.text === 'string' ? o.text : ''
    const model = JsonlAdapter.named(o.model, MODEL) ? o.model : undefined
    const actor: Actor = model === undefined ? { kind: 'main' } : { kind: 'main', model }
    const agent = JsonlAdapter.named(o.agent, AGENT) ? o.agent : undefined
    const commit = type === 'commit' && typeof o.commit === 'string' && COMMIT.test(o.commit) ? o.commit : ''
    const passed = JsonlAdapter.count(o.tests_passed)
    const failed = JsonlAdapter.count(o.tests_failed)
    const status = o.status === 'ok' || o.status === 'fail' ? o.status : 'unknown'
    const outcome: Outcome = { status: failed !== undefined && failed > 0 ? 'fail' : status }
    if (passed !== undefined) outcome.tests_passed = passed
    if (failed !== undefined) outcome.tests_failed = failed
    const isAgent = type === 'agent_spawn' || type === 'agent_return'
    return {
      id,
      ts: l.ts,
      session_id: l.sid,
      event_type: type,
      raw_tool: tool,
      command_head: head,
      command_sub: sub,
      file_paths: JsonlAdapter.paths(o.paths),
      actor,
      intent: EventLine.cut(text, INTENT_MAX),
      outcome,
      tokens: JsonlAdapter.tokens(o.tokens),
      duration_ms: 0,
      commit_sha: commit,
      harness: l.harness,
      ...(isAgent && agent !== undefined ? { agent_id: agent } : {}),
      ...(type === 'user_prompt' ? { prompt_tag: this.tagger.tag(text) } : {}),
      ...(l.type === 'context_loss' ? { context_loss_kind: 'compaction' as ContextLossKind } : {}),
    }
  }

  private static line(row: string): Line | null {
    if (EventLine.bytes(row) > LINE_MAX_BYTES) return null
    let raw: unknown
    try {
      raw = JSON.parse(row)
    } catch {
      return null
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
    const o = raw as Record<string, unknown>
    if (!Harness.valid(o.harness) || o.harness === Harness.DEFAULT || !JsonlAdapter.named(o.harness, TOOL)) return null
    if (!JsonlAdapter.named(o.session, SESSION)) return null
    const ts = JsonlAdapter.time(o.ts)
    if (ts === null) return null
    if (typeof o.type !== 'string' || !TYPES.has(o.type)) return null
    return { harness: o.harness, sid: `${o.harness}-${o.session}`, ts, type: o.type, o }
  }

  private static time(v: unknown): number | null {
    const ms = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN
    return ms > 0 && ms <= TS_MAX ? ms : null
  }

  /** a name is stored as it is, so one that holds a key is refused */
  private static named(v: unknown, shape: RegExp): v is string {
    return typeof v === 'string' && shape.test(v) && Redactor.text(v) === v
  }

  private static tool(v: unknown): string {
    if (typeof v !== 'string') return ''
    const known = KNOWN_TOOLS.get(v.toLowerCase())
    if (known !== undefined) return known
    return JsonlAdapter.named(v, TOOL) ? v : 'other'
  }

  /** a head or sub that redaction would change is dropped: it may be a key */
  private static clean(v: string): string {
    return v.length <= WORD_MAX && Redactor.text(v) === v ? v : ''
  }

  private static count(v: unknown): number | undefined {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined
  }

  private static amount(v: unknown): number {
    return typeof v === 'number' && v >= 0 && v <= AMOUNT_MAX ? v : 0
  }

  private static tokens(v: unknown): Tokens {
    const t = typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
    return { input: JsonlAdapter.amount(t.input), output: JsonlAdapter.amount(t.output), cache_read: JsonlAdapter.amount(t.cache_read), cache_write: JsonlAdapter.amount(t.cache_write) }
  }

  private static paths(v: unknown): string[] {
    if (!Array.isArray(v)) return []
    return v.filter((p): p is string => typeof p === 'string').slice(0, PATH_MAX).map((p) => EventLine.cut(p, PATH_CHARS))
  }
}
