import { describe, expect, test } from 'bun:test'
import type { ProcessEvent } from '../../../hooks/process/event'
import { DemoData } from '../../demo/demo-data'
import { ReportSummary } from './report-summary'
import { SessionList } from './session-list'

const min = 60_000
const demo = DemoData.build()
const idleMs = demo.config.thresholds.idleMs
const at = (ts: number, session_id: string, over: Partial<ProcessEvent> = {}): ProcessEvent =>
  ({ ...demo.events[0], id: `${session_id}:${ts}`, ts, session_id, event_type: 'tool_call', prompt_tag: undefined, ...over })
const ask = { event_type: 'user_prompt', prompt_tag: 'new_request' } as const

describe('SessionList', () => {
  test("a session's time leaves out the wait before a new request and any long pause", () => {
    const events = [at(0, 'a', ask), at(2 * min, 'a'), at(7 * min, 'a', ask), at(8 * min, 'a'), at(8 * min + idleMs + 1, 'a')]
    expect(SessionList.rows(events, {}, {}, idleMs).map((r) => r.ms)).toEqual([3 * min])
  })

  test('the sessions add up to the active time on Overview, whatever order the events come in', () => {
    const events = [at(0, 'a', ask), at(1 * min, 'b', ask), at(2 * min, 'a'), at(3 * min, 'b'), at(6 * min, 'a', ask), at(9 * min, 'a')]
    const rows = SessionList.rows([...events].reverse(), {}, {}, idleMs)
    expect(rows.map((r) => [r.id, r.start, r.ms, r.events])).toEqual([['a', 0, 5 * min, 4], ['b', 1 * min, 2 * min, 2]])
    expect(rows.reduce((n, r) => n + r.ms, 0)).toBe(ReportSummary.of({ ...demo, events, log: events }).activeMs)
  })
})
