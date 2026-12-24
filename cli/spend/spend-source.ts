import type { Database } from 'bun:sqlite'

import type { ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import type { StepRow } from '../trajectory/step-row'
import { SpendFinder } from './spend-finder'
import type { SpendItem } from './spend-item'

const ITEMS_MAX = 20

/** what names a step of the report */
type StepKey = Pick<ProcessEvent, 'id' | 'session_id'>

/** reads the steps of the report's own events from a read-only handle and sums the spend */
export class SpendSource {
  constructor(private readonly db: Database) {}

  /** tasks counts every spend item; items are the ITEMS_MAX most expensive by tokens */
  summary(events: readonly StepKey[], config: ProcessConfig): { tasks: number; tokens: number; ms: number; items: SpendItem[] } {
    const all = SpendFinder.find(this.stepsOf(events), config)
    const byTokens = [...all].sort((a, b) => b.tokens - a.tokens)
    return {
      tasks: all.length,
      tokens: all.reduce((s, i) => s + i.tokens, 0),
      ms: all.reduce((s, i) => s + i.ms, 0),
      items: byTokens.slice(0, ITEMS_MAX),
    }
  }

  /** the step of every event in time order, with its files; by id, because a session can hold steps logged under another case */
  stepsOf(events: readonly StepKey[]): StepRow[] {
    const ids = new Set(events.map((e) => e.id))
    const sessions = JSON.stringify([...new Set(events.map((e) => e.session_id))])
    const files = new Map<string, string[]>()
    for (const r of this.db.query(
      `SELECT f.step_id AS step_id, f.path AS path FROM step_file f JOIN step s ON s.id = f.step_id
       WHERE s.session_id IN (SELECT value FROM json_each(?)) ORDER BY f.path`,
    ).all(sessions) as { step_id: string; path: string }[]) {
      const list = files.get(r.step_id)
      if (list) list.push(r.path)
      else files.set(r.step_id, [r.path])
    }
    const rows = this.db.query(
      `SELECT id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub,
              outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms,
              actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset
       FROM step WHERE session_id IN (SELECT value FROM json_each(?)) ORDER BY ts, id`,
    ).all(sessions) as Omit<StepRow, 'files'>[]
    return rows.filter((r) => ids.has(r.id)).map((r) => ({ ...r, files: (files.get(r.id) ?? []).slice(0, 10) }))
  }
}
