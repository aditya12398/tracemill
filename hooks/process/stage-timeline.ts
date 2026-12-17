import { NAMES } from '../manifest-stage'
import type { ReadEvent } from './event'

export interface StageSource { stageAt(ts: number): string }

type Move = { ts: number; stage: string }

const MOVED_ON = 'moved on to '

export class StageTimeline implements StageSource {
  readonly moves: Move[]
  private readonly initial: string

  constructor(moves: Move[], initial: string = NAMES[0]) {
    this.moves = [...moves].sort((a, b) => a.ts - b.ts)
    this.initial = initial
  }

  stageAt(ts: number): string {
    const last = this.moves.filter((m) => m.ts <= ts).pop()
    return last ? last.stage : this.initial
  }

  static fromPipelineRecord(json: unknown): StageTimeline {
    if (typeof json !== 'object' || json === null) return new StageTimeline([])
    const events = (json as { events?: unknown }).events
    if (!Array.isArray(events)) return new StageTimeline([])
    const moves: Move[] = []
    for (const e of events) {
      if (typeof e !== 'object' || e === null) continue
      const { at, what } = e as { at?: unknown; what?: unknown }
      if (typeof at !== 'number' || typeof what !== 'string' || !what.startsWith(MOVED_ON)) continue
      const stage = what.slice(MOVED_ON.length)
      if (stage.length > 0) moves.push({ ts: at, stage })
    }
    return new StageTimeline(moves)
  }

  static moveEvent(m: Move, sessionId: string): ReadEvent {
    return {
      id: `${sessionId}:stage-${m.ts}`,
      ts: m.ts,
      session_id: sessionId,
      event_type: 'stage_move',
      raw_tool: '',
      command_head: '',
      command_sub: '',
      file_paths: [],
      actor: { kind: 'main' },
      intent: `${MOVED_ON}${m.stage}`,
      outcome: { status: 'ok' },
      tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
      duration_ms: 0,
      commit_sha: '',
    }
  }
}
