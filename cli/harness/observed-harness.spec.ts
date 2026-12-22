import { expect, test } from 'bun:test'

import type { ProcessEvent } from '../../hooks/process/event'
import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import { GapFinder } from '../mining/gap-finder'
import { call } from '../mining/mining-test-data'
import { MistakeMiner } from '../mining/mistake-miner'
import { ObservedHarness } from './observed-harness'

const fail = (task: string, ts: number, model = 'm-big'): ProcessEvent => {
  const e = call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error', tokens: 5 })
  return { ...e, id: `${task}:${ts}`, session_id: 's', task_id: task, case: 'demo', ts, actor: { ...e.actor, model } }
}

test('repeated mistakes become observed gaps with the same counts the gaps command prints', () => {
  const events = [fail('t1', 1), fail('t2', 2), fail('t2', 3)]
  const h = ObservedHarness.of(events)!
  const cli = GapFinder.find(MistakeMiner.mine(TraceBuilder.build(events, 'task')))
  expect(h.gaps.map((g) => [g.failure, g.occurrences, g.tasksHit])).toEqual(cli.map((g) => [g.failure, g.occurrences, g.tasksHit]))
  expect(h.gaps[0]).toMatchObject({ basis: 'observed', tasksLost: null, runs: [] })
  expect(h.source).toBe('recorded')
})

test('nothing that was not measured gets a number', () => {
  const h = ObservedHarness.of([fail('t1', 1), fail('t2', 2)])!
  expect([h.baseline, h.rounds, h.fixes]).toEqual([null, [], []])
})

test('no repeated mistake: no harness data at all, so the page keeps its empty state', () => {
  expect(ObservedHarness.of([fail('t1', 1)])).toBeUndefined()
  expect(ObservedHarness.of([])).toBeUndefined()
})

test('the model is the one with the most steps; several are said as such', () => {
  expect(ObservedHarness.of([fail('t1', 1), fail('t2', 2)])!.model).toBe('m-big')
  expect(ObservedHarness.of([fail('t1', 1), fail('t2', 2), fail('t3', 3, 'm-small')])!.model).toBe('several models, mostly m-big')
  expect(ObservedHarness.of([fail('t1', 1, ''), fail('t2', 2, '')])!.model).toBe('a model that was not recorded')
})
