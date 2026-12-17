import { Harness } from './harness'
import { Redactor } from './redactor'

export const SCHEMA_VERSION = 1

export type EventType = 'tool_call' | 'stage_move' | 'decision' | 'user_prompt' | 'context_loss' | 'friction' | 'commit' | 'agent_spawn' | 'agent_return' | 'session_start' | 'session_end' | 'model_turn'
export type PromptTag = 'new_request' | 'approval' | 'correction'
export type ContextLossKind = 'compaction' | 'handoff' | 'restart'
export type FrictionKind = 'permission_denial' | 'hook_block' | 'tool_error' | 'retry'

export interface Actor { kind: 'main' | 'agent'; agent_id?: string; agent_type?: string; model?: string }
export interface Tokens { input: number; output: number; cache_read: number; cache_write: number }
export interface Outcome { status: 'ok' | 'fail' | 'unknown'; tests_passed?: number; tests_failed?: number }

export interface ProcessEvent {
  v: number                    // SCHEMA_VERSION
  id: string                   // `${session_id}:${sourceId}`; sourceId is a tool_use id, a record uuid, or `${kind}-${ts}`; deterministic
  ts: number                   // epoch ms
  run_id: string; session_id: string; task_id: string; case: string; stage: string
  event_type: EventType
  raw_tool: string             // '' when not a tool event
  command_head: string         // see EventLine.commandHead for Bash; the name for a Skill call or a slash command; else ''
  command_sub: string          // see EventLine.commandSub; '' when none
  file_paths: string[]         // paths only, at most 10
  actor: Actor
  intent: string               // at most 200 code points
  outcome: Outcome
  tokens: Tokens               // zeros when unknown
  duration_ms: number          // 0 when unknown
  commit_sha: string           // '' unless event_type is commit
  harness?: string             // absent means claude-code; read it with Harness.of
  source: 'live' | 'backfill'
  approximate: boolean
  agent_id?: string            // on agent_spawn and agent_return: the child agent. Events inside a run carry it in actor.agent_id
  agent_task?: string; parent_event_id?: string; agent_calls?: number; agent_span_ms?: number
  decision?: { question: string; options: string[]; choice: string }
  prompt_tag?: PromptTag
  context_loss_kind?: ContextLossKind
  friction_kind?: FrictionKind
}

/** What a reader produces; EventEnricher (task 06) adds the rest. */
export type ReadEvent = Omit<ProcessEvent, 'v' | 'run_id' | 'task_id' | 'case' | 'stage' | 'source' | 'approximate'>

const LINE_MAX_BYTES = 4000
const PATHS_MAX = 10
const PATHS_SHRUNK = 3
const INTENT_SHRUNK = 80
const OPTIONS_SHRUNK = 4
const SKIPPED_PREFIX = new Set(['sudo', 'env', 'time'])

export class EventLine {
  static serialize(e: ProcessEvent, intentMax = 200): string {
    const intent = EventLine.cut(e.intent, intentMax)
    const short = EventLine.cut(e.intent, INTENT_SHRUNK)
    const asked = EventLine.redacted(e.decision)
    const decision = asked && { ...asked, options: asked.options.slice(0, OPTIONS_SHRUNK) }
    e = { ...e, decision: asked, ...(e.agent_task === undefined ? {} : { agent_task: Redactor.text(e.agent_task) }) }
    e = {
      ...e,
      // `_` is a word character, so a key after `mcp__` has no word boundary: each part is redacted alone
      raw_tool: (e.raw_tool ?? '').split('__').map((part) => Redactor.text(part)).join('__'),
      command_head: Redactor.text(e.command_head ?? ''),
      file_paths: (e.file_paths ?? []).map((path) => Redactor.text(path)),
      actor: EventLine.named(e.actor),
    }
    const attempts: ProcessEvent[] = [
      { ...e, intent, file_paths: e.file_paths.slice(0, PATHS_MAX) },
      { ...e, intent, file_paths: e.file_paths.slice(0, PATHS_SHRUNK) },
      { ...e, intent: short, file_paths: e.file_paths.slice(0, PATHS_SHRUNK) },
      { ...e, intent: short, file_paths: e.file_paths.slice(0, PATHS_SHRUNK), decision },
    ]
    const line = attempts.map((a) => JSON.stringify(a)).find((l) => EventLine.bytes(l) <= LINE_MAX_BYTES)
    return line ?? JSON.stringify(attempts[attempts.length - 1])
  }

  /** the names in an actor come from a log, so they are redacted like any other text */
  private static named(actor: Actor | undefined): Actor {
    const { model, agent_type } = actor ?? {}
    return {
      ...(actor ?? { kind: 'main' }),
      ...(model === undefined ? {} : { model: Redactor.text(model) }),
      ...(agent_type === undefined ? {} : { agent_type: Redactor.text(agent_type) }),
    }
  }

  static parse(line: string): ProcessEvent | null {
    let raw: unknown
    try {
      raw = JSON.parse(line)
    } catch {
      return null
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
    const o = raw as Record<string, unknown>
    if (typeof o.id !== 'string' || typeof o.ts !== 'number' || typeof o.event_type !== 'string' || typeof o.session_id !== 'string') return null
    const tokens = (typeof o.tokens === 'object' && o.tokens !== null ? o.tokens : {}) as Partial<Tokens>
    const outcome = (typeof o.outcome === 'object' && o.outcome !== null ? o.outcome : { status: 'unknown' }) as Outcome
    const actor = (typeof o.actor === 'object' && o.actor !== null ? o.actor : { kind: 'main' }) as Actor
    // spread first, then drop a harness that is not a plain name
    const { harness, ...rest } = o
    return {
      ...rest,
      ...(Harness.valid(harness) ? { harness } : {}),
      v: typeof o.v === 'number' ? o.v : 0,
      id: o.id,
      ts: o.ts,
      run_id: typeof o.run_id === 'string' ? o.run_id : '',
      session_id: o.session_id,
      task_id: typeof o.task_id === 'string' ? o.task_id : '',
      case: typeof o.case === 'string' ? o.case : '',
      stage: typeof o.stage === 'string' ? o.stage : '',
      event_type: o.event_type,
      raw_tool: typeof o.raw_tool === 'string' ? o.raw_tool : '',
      command_head: typeof o.command_head === 'string' ? o.command_head : '',
      command_sub: typeof o.command_sub === 'string' && Redactor.text(o.command_sub) === o.command_sub ? o.command_sub : '',
      file_paths: Array.isArray(o.file_paths) ? (o.file_paths as string[]) : [],
      actor,
      intent: typeof o.intent === 'string' ? Redactor.text(o.intent) : '',
      ...(typeof o.agent_task === 'string' ? { agent_task: Redactor.text(o.agent_task) } : {}),
      ...(o.decision ? { decision: EventLine.redacted(o.decision as ProcessEvent['decision']) } : {}),
      outcome,
      tokens: { input: tokens.input ?? 0, output: tokens.output ?? 0, cache_read: tokens.cache_read ?? 0, cache_write: tokens.cache_write ?? 0 },
      duration_ms: typeof o.duration_ms === 'number' ? o.duration_ms : 0,
      commit_sha: typeof o.commit_sha === 'string' ? o.commit_sha : '',
      source: o.source === 'backfill' ? 'backfill' : 'live',
      approximate: o.approximate === true,
    } as ProcessEvent
  }

  static commandHead(command: string): string {
    return EventLine.split(command).head
  }

  static commandSub(command: string): string {
    const { head, args } = EventLine.split(command)
    const sub = (head === 'python' || head === 'python3') && args.includes('-m')
      ? args[args.indexOf('-m') + 1]
      : args.find((a) => !a.startsWith('-'))
    return sub && /^[a-z][a-z0-9:_-]{0,20}$/.test(sub) && Redactor.text(sub) === sub ? sub : ''
  }

  static cut(text: string, max: number): string {
    // redacted first: a cut could leave a part of a key that no shape matches
    return Array.from(Redactor.text(text)).slice(0, max).join('')
  }

  private static split(command: string): { head: string; args: string[] } {
    let rest = command.trim()
    const cd = /^cd\s+\S+\s*(?:&&|;)\s*/
    while (cd.test(rest)) rest = rest.replace(cd, '')
    const words = rest.split(/\s+/).filter(Boolean)
    let i = 0
    while (i < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]) || SKIPPED_PREFIX.has(words[i]))) i++
    const word = words[i]
    if (word === undefined) return { head: '', args: [] }
    return { head: word.split('/').pop() ?? '', args: words.slice(i + 1) }
  }

  private static redacted(d: ProcessEvent['decision']): ProcessEvent['decision'] {
    if (!d) return d
    const clean = (v: unknown): string => Redactor.text(typeof v === 'string' ? v : '')
    return { question: clean(d.question), options: Array.isArray(d.options) ? d.options.map(clean) : [], choice: clean(d.choice) }
  }

  static bytes(text: string): number {
    let n = 0
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0
      n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4
    }
    return n
  }
}
