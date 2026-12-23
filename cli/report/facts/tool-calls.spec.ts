import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../hooks/process/event'
import { makeReportFixture } from '../fixtures/report-fixture'
import { ToolCalls } from './tool-calls'

const base = makeReportFixture().events.find((e) => e.event_type === 'tool_call')!
const ev = (over: Partial<ProcessEvent>): ProcessEvent => ({ ...base, ...over })

describe('ToolCalls', () => {
  test('a call is a tool call, or a call that was stopped or failed and was logged only as friction', () => {
    const events = [
      ev({ id: 'a', event_type: 'tool_call', outcome: { status: 'ok' } }),
      ev({ id: 'b', event_type: 'tool_call', outcome: { status: 'fail' } }),
      // the echo of b: the same failure logged a second time
      ev({ id: 'b:err', event_type: 'friction', friction_kind: 'tool_error', outcome: { status: 'fail' } }),
      // a call a hook stopped: no tool call was logged, only this
      ev({ id: 'c', event_type: 'friction', friction_kind: 'hook_block', outcome: { status: 'fail' } }),
      // a retry mark says something about a call, it is none
      ev({ id: 'd', event_type: 'friction', friction_kind: 'retry', outcome: { status: 'ok' } }),
      ev({ id: 'e', event_type: 'model_turn', outcome: { status: 'fail' } }),
    ]
    expect(ToolCalls.of(events).map((e) => e.id)).toEqual(['a', 'b', 'c'])
    expect(ToolCalls.failed(events).map((e) => e.id)).toEqual(['b', 'c'])
  })

  test('on the sample data every failed event is one failed call: 11 tool calls and 4 stopped calls', () => {
    const events = makeReportFixture().events
    expect(ToolCalls.failed(events).length).toBe(15)
    expect(ToolCalls.failed(events).length).toBe(events.filter((e) => e.outcome.status === 'fail').length)
  })
})
