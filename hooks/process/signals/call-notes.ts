import { EventLine } from '../event'
import type { HookDecision, Permission, ReadEvent } from '../event'
import type { SignalNotes, CallResult } from './signal-notes'
import type { SignalSetting } from './signal-setting'

const MAX_NOTES = 500
const REFUSED = /doesn't want to proceed|permission|denied|not allowed|was blocked/i

type Verdict = { decision?: string; reason?: string; rule?: string; hook?: string }
interface Note { asked?: { ts: number; by: Permission['by']; rule?: string }; hook?: HookDecision; ranAt?: number }

/** What the hooks saw of a call before it ran, kept until its result reaches the transcript. Synchronous: only a Map. */
export class CallNotes implements SignalNotes {
  private readonly notes = new Map<string, Note>()
  private session: Partial<ReadEvent> | undefined

  constructor(private readonly settings: SignalSetting, private readonly intentMax: number) {}

  size(): number {
    return this.notes.size
  }

  checked(ts: number, toolUseId: string | undefined, verdict: Verdict): void {
    if (!toolUseId || !verdict) return
    const note: Note = {}
    const s = this.settings
    if (s.hooks && verdict.hook) {
      const decision = verdict.decision
      if (decision === 'allow' || decision === 'ask' || decision === 'deny') {
        note.hook = { hook: verdict.hook, decision }
        if (s.content && verdict.reason) note.hook.reason = EventLine.cut(verdict.reason, this.intentMax)
      }
    }
    if (s.permissions && verdict.decision === 'ask') {
      const by = verdict.hook ? 'hook' : verdict.rule ? 'rule' : 'mode'
      note.asked = { ts, by, ...(s.content && verdict.rule ? { rule: EventLine.cut(verdict.rule, this.intentMax) } : {}) }
    }
    if (!note.hook && !note.asked) return
    this.notes.delete(toolUseId)
    this.notes.set(toolUseId, note)
    if (this.notes.size > MAX_NOTES) this.notes.delete(this.notes.keys().next().value as string)
  }

  /** Whether `ran` would record anything: lets the caller skip reading the clock for a call nobody asked about. */
  awaitsRun(toolUseId: string | undefined): boolean {
    const note = toolUseId ? this.notes.get(toolUseId) : undefined
    return note?.asked !== undefined && note.ranAt === undefined
  }

  ran(ts: number, toolUseId: string | undefined): void {
    const note = toolUseId ? this.notes.get(toolUseId) : undefined
    if (note?.asked) note.ranAt = ts
  }

  forCall(toolUseId: string, result: CallResult | null): Partial<ReadEvent> | undefined {
    const note = this.notes.get(toolUseId)
    if (!note) return undefined
    this.notes.delete(toolUseId)
    const out: Partial<ReadEvent> = {}
    if (note.asked) {
      const { ts, by, rule } = note.asked
      let answer: Permission['answer'] = 'unknown'
      let delay = 0
      if (note.ranAt !== undefined) {
        answer = 'allow'
        delay = note.ranAt - ts
      } else if (result?.isError && REFUSED.test(result.text)) {
        answer = 'deny'
        delay = result.ts - ts
      }
      out.permission = { by, answer, delay_ms: Math.max(0, delay), ...(rule ? { rule } : {}) }
    }
    if (note.hook) out.hook_decision = note.hook
    return out
  }

  setSession(fields: Partial<ReadEvent>): void {
    this.session = { ...this.session, ...fields }
  }

  forSessionStart(): Partial<ReadEvent> | undefined {
    return this.session
  }
}
