import { expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../../hooks/process/event'
import { StepSignature } from '../../../mining/step-signature'
import type { FailureModeSummary } from '../../report-data'
import type { HarnessGap } from '../harness/harness-data'
import { CauseGapJoin } from './cause-gap-join'

function step(id: string, head: string, sub = '', task = id): ProcessEvent {
  return { id, task_id: task, event_type: 'tool_call', raw_tool: 'Bash', command_head: head, command_sub: sub, file_paths: [] } as unknown as ProcessEvent
}

function cause(id: string, stepIds: string[] | undefined, lostMs = 0): FailureModeSummary {
  return { id, name: id, lostMs, stepIds } as unknown as FailureModeSummary
}

function gap(id: string, e: ProcessEvent | null, tasksHit = 1, errorKind = ''): HarnessGap {
  const signature = e === null ? undefined : `failed|${StepSignature.of(e)}${errorKind === '' ? '' : `|${errorKind}`}`
  return { id, tasksHit, ...(signature === undefined ? {} : { signature }) } as unknown as HarnessGap
}

function ids(causes: FailureModeSummary[], gaps: HarnessGap[], events: ProcessEvent[]): Array<[string | null, string | null]> {
  return CauseGapJoin.of(causes, gaps, events).map((x) => [x.cause?.id ?? null, x.gap?.id ?? null])
}

const test1 = step('e1', 'bun', 'test')
const push = step('e2', 'git', 'push')

test('a cause and a gap with the same step signature join', () => {
  expect(ids([cause('c1', ['e1'])], [gap('g1', test1, 1, 'tests_failed')], [test1])).toEqual([['c1', 'g1']])
})

test('the whole step signature must match, not the tool alone', () => {
  expect(ids([cause('c1', ['e1'])], [gap('g1', push)], [test1, push])).toEqual([['c1', null], [null, 'g1']])
})

test('an unmatched gap stands alone', () => {
  expect(ids([], [gap('g1', test1)], [test1])).toEqual([[null, 'g1']])
})

test('an unmatched cause stands alone', () => {
  expect(ids([cause('c1', ['e1']), cause('c2', undefined)], [], [test1])).toEqual([['c1', null], ['c2', null]])
})

test('a gap never joins two causes', () => {
  const events = [test1, step('e3', 'bun', 'test'), step('e4', 'bun', 'test')]
  const causes = [cause('a', ['e1']), cause('b', ['e3', 'e4'])]
  expect(ids(causes, [gap('g1', test1, 2)], events)).toEqual([['b', 'g1'], ['a', null]])
})

test('a tie on matching steps goes to the lower cause id', () => {
  const events = [test1, step('e3', 'bun', 'test')]
  expect(ids([cause('b', ['e3']), cause('a', ['e1'])], [gap('g1', test1, 2)], events)).toEqual([['a', 'g1'], ['b', null]])
})

test('a cause takes one gap, so its lost time is counted once', () => {
  const causes = [cause('c1', ['e1'], 5)]
  const gaps = [gap('g2', test1, 1, 'timeout'), gap('g1', test1, 1, 'tests_failed')]
  expect(ids(causes, gaps, [test1])).toEqual([['c1', 'g1'], [null, 'g2']])
})

test('gaps without signature (older data) stand alone', () => {
  expect(ids([cause('c1', ['e1'])], [gap('g1', null)], [test1])).toEqual([['c1', null], [null, 'g1']])
})

test('a step that is not a tool call joins nothing', () => {
  const prompt = { id: 'e9', task_id: 't', event_type: 'user_prompt' } as unknown as ProcessEvent
  const empty = { id: 'g1', tasksHit: 1, signature: 'failed|' } as unknown as HarnessGap
  expect(ids([cause('c1', ['e9'])], [empty], [prompt])).toEqual([['c1', null], [null, 'g1']])
})

test('order: most lost time first, then most tasks hit, unmeasured time last', () => {
  const events = [test1, push, step('e5', 'ls', '', 't1'), step('e6', 'ls', '', 't2'), step('e7', 'ls', '', 't2')]
  const causes = [cause('one-task', ['e2'], 10), cause('two-tasks', ['e5', 'e6', 'e7'], 10), cause('most-time', ['e1'], 20), cause('free', [], 0)]
  const gaps = [gap('few', step('x', 'make'), 2), gap('many', step('y', 'cargo'), 7)]
  expect(ids(causes, gaps, events)).toEqual([['most-time', null], ['two-tasks', null], ['one-task', null], ['free', null], [null, 'many'], [null, 'few']])
})

function echo(callId: string, task = callId): ProcessEvent {
  return { id: `${callId}:err`, task_id: task, event_type: 'friction', raw_tool: '', command_head: '', command_sub: '', file_paths: [] } as unknown as ProcessEvent
}

test('a cause listing the friction echo joins the gap of the call', () => {
  const denied = { id: 'g1', tasksHit: 1, signature: `denied|${StepSignature.of(push)}|permission` } as unknown as HarnessGap
  expect(ids([cause('c1', ['e2:err'])], [denied], [push, echo('e2')])).toEqual([['c1', 'g1']])
})

test('a call and its echo count as one matching step', () => {
  const events = [test1, echo('e1'), step('e3', 'bun', 'test'), step('e4', 'bun', 'test')]
  const causes = [cause('a', ['e1', 'e1:err']), cause('b', ['e3', 'e4'])]
  expect(ids(causes, [gap('g1', test1, 2)], events)).toEqual([['b', 'g1'], ['a', null]])
})
