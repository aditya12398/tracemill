import { expect, test } from 'bun:test'

import type { ProcessEvent } from './event'
import { ERROR_KINDS } from './error-kind'
import { FailureEcho } from './failure-echo'

const ev = (id: string, event_type: string): ProcessEvent => ({ id, event_type }) as unknown as ProcessEvent

test('the second record of one failed call is an echo; a call and a lone friction event are not', () => {
  expect(FailureEcho.is(ev('s:toolu_1:err', 'friction'))).toBe(true)
  expect(FailureEcho.is(ev('s:toolu_1', 'tool_call'))).toBe(false)
  expect(FailureEcho.is(ev('s:toolu_1:retry', 'friction'))).toBe(false)
  expect(FailureEcho.callId('s:toolu_1:err')).toBe('s:toolu_1')
  expect(FailureEcho.callId('s:toolu_1')).toBe('s:toolu_1')
})

test('every known kind has words, an unknown one has none', () => {
  for (const k of ERROR_KINDS.filter((k) => k !== 'other')) expect(FailureEcho.reason(k)).toBeTruthy()
  expect(FailureEcho.reason('other')).toBeNull()
  expect(FailureEcho.reason(undefined)).toBeNull()
})
