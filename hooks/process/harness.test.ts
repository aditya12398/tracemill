import { expect, test } from 'claude-code/testing'

import { EventLine } from './event'
import { Harness } from './harness'

const line = (over: Record<string, unknown> = {}) => JSON.stringify({ id: 's:1', ts: 1, event_type: 'tool_call', session_id: 's', ...over })

test('an event without a harness is claude-code', () => {
  const e = EventLine.parse(line())!
  expect('harness' in e).toBe(false)
  expect(Harness.of(e)).toBe('claude-code')
})

test('a harness name is kept through serialize and parse', () => {
  const e = EventLine.parse(line({ harness: 'opencode' }))!
  expect(Harness.of(EventLine.parse(EventLine.serialize(e))!)).toBe('opencode')
})

test('a name that is not a short lowercase word is dropped', () => {
  for (const harness of [7, '', 'Open Code', '<b>', 'a'.repeat(41), null]) {
    const e = EventLine.parse(line({ harness }))!
    expect('harness' in e).toBe(false)
  }
})
