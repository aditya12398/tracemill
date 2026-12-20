import { EventLine } from './event'
import type { ReadEvent, Tokens } from './event'
import type { PromptTagger } from './prompt-tagger'
import type { SignalNotes } from './signals/signal-notes'
import type { SignalSetting } from './signals/signal-setting'
import { TranscriptReader } from './transcript-reader'

export interface AgentMeta { agentType: string; description: string; model: string }

export interface AgentRunOptions {
  sessionId: string
  agentId: string
  meta: AgentMeta
  spawnEventId: string
  tagger: PromptTagger
  intentMax: number
  notes?: SignalNotes
  signals?: SignalSetting
}

const zeros = (): Tokens => ({ input: 0, output: 0, cache_read: 0, cache_write: 0 })
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const hasTokens = (t: Tokens): boolean => t.input > 0 || t.output > 0 || t.cache_read > 0 || t.cache_write > 0

export class AgentRunReader {
  private readonly inner: TranscriptReader
  private first: number | undefined
  private last: number | undefined
  private calls = 0
  private readonly total = zeros()

  constructor(private readonly o: AgentRunOptions) {
    this.inner = new TranscriptReader({
      sessionId: o.sessionId,
      tagger: o.tagger,
      actor: { kind: 'agent', agent_id: o.agentId, agent_type: o.meta.agentType, model: o.meta.model },
      intentMax: o.intentMax,
      sidechain: true,
      emitStart: false,
      notes: o.notes,
      signals: o.signals,
    })
  }

  static parseMeta(text: string | null): AgentMeta | null {
    if (text === null) return null
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      return null
    }
    if (!isObject(raw) || typeof raw.agentType !== 'string') return null
    return {
      agentType: raw.agentType,
      description: typeof raw.description === 'string' ? raw.description : '',
      model: typeof raw.model === 'string' ? raw.model : '',
    }
  }

  feed(chunk: string): ReadEvent[] {
    return this.track(this.inner.feed(chunk))
  }

  finish(): ReadEvent[] {
    const events = this.track(this.inner.flush())
    return [...events, this.returnEvent()]
  }

  private track(events: ReadEvent[]): ReadEvent[] {
    return events.map((e) => {
      this.first ??= e.ts
      this.last = e.ts
      this.add(e.tokens)
      if ((e.event_type === 'model_turn' || e.event_type === 'tool_call') && hasTokens(e.tokens)) this.calls += 1
      return { ...e, parent_event_id: this.o.spawnEventId }
    })
  }

  private add(t: Tokens): void {
    this.total.input += t.input
    this.total.output += t.output
    this.total.cache_read += t.cache_read
    this.total.cache_write += t.cache_write
  }

  private returnEvent(): ReadEvent {
    const { agentId, meta, sessionId } = this.o
    const actor = { kind: 'agent' as const, agent_id: agentId, agent_type: meta.agentType, model: meta.model }
    const span = this.first === undefined || this.last === undefined ? 0 : Math.max(0, this.last - this.first)
    return {
      id: `${sessionId}:${agentId}:return`,
      ts: this.last ?? 0,
      session_id: sessionId,
      event_type: 'agent_return',
      raw_tool: '',
      command_head: '',
      command_sub: '',
      file_paths: [],
      actor,
      intent: '',
      outcome: { status: 'ok' },
      tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, // the run's tokens are on its inner events: counting them here too would double every total
      duration_ms: 0,
      commit_sha: '',
      agent_id: agentId,
      agent_task: EventLine.cut(meta.description, this.o.intentMax),
      agent_calls: this.calls,
      agent_span_ms: span,
      parent_event_id: this.o.spawnEventId,
    }
  }
}
