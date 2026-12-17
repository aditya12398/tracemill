import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FindingContext } from './finding-context'
import { FlagsView } from './flags-view'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const AT = Date.UTC(2026, 11, 10, 14, 2)
let n = 0
const ev = (tool: string, over: Partial<ProcessEvent> = {}): ProcessEvent => {
  n += 1
  return { v: 1, id: `e${n}`, ts: AT + n * 60000, run_id: 'r', session_id: 's1', task_id: 'T', case: 'c', stage: 'Test', event_type: 'tool_call', raw_tool: tool, command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false, ...over } as ProcessEvent
}
const run = () => ev('Bash', { command_head: 'pytest', command_sub: 'tests/test_pay.py', outcome: { status: 'fail' } })
const events = [ev('', { event_type: 'user_prompt', intent: 'Add card payments', ts: AT }), ...Array.from({ length: 8 }, run)]
const g = globalThis as { document?: unknown; localStorage?: unknown }
let saved: [unknown, unknown]
beforeEach(() => {
  saved = [g.document, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
})
afterEach(() => {
  ;[g.document, g.localStorage] = saved
})

const all = (x: FakeNode, p: (y: FakeNode) => boolean): FakeNode[] => [...(p(x) ? [x] : []), ...x.children.flatMap((c) => all(c, p))]
const cls = (x: FakeNode, name: string): FakeNode[] => all(x, (y) => (y.attributes.class ?? '').split(' ').includes(name))
const render = (): FakeNode => {
  const into = new FakeDocument(['app']).createElement('div')
  new FlagsView(new ViewState(), { events, config: DEFAULT_CONFIG, sessionNames: { s1: 'Card payments' } }).render(into as unknown as HTMLElement)
  return into
}

describe('a finding says where it happened', () => {
  test('its title is a sentence, and under it the session, the time and the prompt of the task', () => {
    const block = cls(render(), 'finding-block')[0]
    expect(cls(block, 'finding-title')[0].textContent).toBe('Run tests: pytest ran 8 times in a row')
    expect(cls(block, 'finding-where')[0].textContent).toBe('Card payments · 10 Dec 14:04 · “Add card payments”')
    expect(cls(block, 'finding-say')[0].textContent).toContain('Ran tests, failed')
    expect(block.textContent).not.toContain('event ')
  })

  test('the detail lists what happened, step by step, the rest one click away', () => {
    const root = render()
    const detail = cls(root, 'finding-detail')[0]
    expect(detail.textContent).toContain('Task: “Add card payments”')
    const step = cls(detail, 'step')[0]
    expect(step.children.map((c) => c.textContent)).toEqual(['14:04', 'Ran tests', 'pytest tests/test_pay.py', 'failed'])
    expect(step.attributes.href).toBe('#event/e2')
    expect(cls(detail, 'step').length).toBe(5)
    cls(detail, 'steps-more')[0].dispatch('click')
    expect(cls(detail, 'step').length).toBe(8)
  })

  test('says what the kinds of finding mean', () => {
    expect(cls(render(), 'finding-meaning')[0].textContent).toContain('task it happened in')
  })
})

describe('a return to a stage says what was done there', () => {
  const day = 86_400_000
  const move = (session: string, ts: number) => ev('', { id: `m${ts}`, event_type: 'stage_move', session_id: session, ts, stage: 'Test' })
  const log = [
    move('s2', AT + day), ev('Bash', { id: 'b', session_id: 's2', ts: AT + day + 1000, command_head: 'pytest', outcome: { status: 'fail' } }),
    move('s1', AT), ev('', { id: 'reply', event_type: 'model_turn', ts: AT + 500 }), ev('Edit', { id: 'a', ts: AT + 1000, file_paths: ['/p/src/pay.ts'] }),
  ]
  const flag = { id: 'f', kind: 'rework' as const, trace_id: 'r', label: 'Test', evidence: [`m${AT + day}`, `m${AT}`], at: AT, measure: 2, unit: 'count' as const }
  const context = () => new FindingContext(log, ActivityMapper.shared(DEFAULT_CONFIG.mapping)).of(flag)

  test('each stage change is told as the first thing done after it, oldest first', () => {
    expect(context().steps.map((s) => [s.id, s.verb, s.detail, s.outcome])).toEqual([['a', 'Back in Test: Edited code', 'src/pay.ts', ''], ['b', 'Back in Test: Ran tests', 'pytest', 'failed']])
  })

  test('steps on different days carry the day', () => {
    expect(context().steps.map((s) => s.time)).toEqual(['10 Dec 14:02', '11 Dec 14:02'])
  })
})
