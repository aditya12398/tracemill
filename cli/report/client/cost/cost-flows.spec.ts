import { describe, expect, test } from 'bun:test'

import { TaskProfiler } from '../../../../hooks/process/analysis/task-profiler'
import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { makeReportFixture } from '../../fixtures/report-fixture'
import { BeforeAfterModel } from '../before-after-model'
import { CostFixture } from './cost-fixture'
import { CostFlows, type CostFlowSet } from './cost-flows'

const columnSums = (set: CostFlowSet): number[] => set.columns.map((col) => col.reduce((a, n) => a + n.value, 0))

describe('CostFlows', () => {
  test('a step kept failing is the report\'s own loop rule: different npm commands are not one step', () => {
    const run = (id: string, ts: number, sub: string, status: 'ok' | 'fail') =>
      CostFixture.ev({ id, ts, raw_tool: 'Bash', command_head: 'npm', command_sub: sub, outcome: { status } })
    const events = [run('e1', 1000, 'test', 'fail'), run('e2', 2000, 'install', 'fail'), run('e3', 3000, 'run lint', 'ok')]
    expect(TaskProfiler.of(events, DEFAULT_CONFIG)[0]!.loops).toBe(0)
    expect(CostFlows.tokens(events, DEFAULT_CONFIG).tasks[0]!.failing).toBe(false)
  })

  test('on the report fixture a task kept failing exactly when its profile looped', () => {
    const data = makeReportFixture()
    const looped = new Set(TaskProfiler.of(data.events, data.config).filter((p) => p.loops > 0).map((p) => p.key))
    const set = CostFlows.tokens(data.events, data.config)
    expect(new Set(set.tasks.filter((t) => t.failing).map((t) => t.key))).toEqual(looped)
  })

  test('tokens flows sum to the total in each column', () => {
    const data = makeReportFixture()
    const set = CostFlows.tokens(data.events, data.config)
    const output = data.events.reduce((a, e) => a + e.tokens.output, 0)
    expect(set.total).toBe(output)
    expect(set.total).toBeGreaterThan(0)
    for (const sum of columnSums(set)) expect(sum).toBe(output)
    expect(set.records.reduce((a, r) => a + r.v, 0)).toBe(output)
  })

  test('activities under 3% merge into one node named by their names joined with "and"', () => {
    const events = CostFixture.events([
      { id: 'a', name: 'build the cart', stages: { Build: 900, Test: 80, Explore: 15, Ship: 5 }, finished: true, failing: false },
    ])
    const set = CostFlows.tokens(events, DEFAULT_CONFIG)
    expect(set.columns[0].map((n) => [n.label, n.value])).toEqual([
      ['building', 900],
      ['testing', 80],
      ['exploring and planning and shipping', 20],
    ])
  })

  test('one small activity alone keeps its own name', () => {
    const events = CostFixture.events([
      { id: 'a', name: 'build the cart', stages: { Build: 900, Test: 80, Plan: 20 }, finished: true, failing: false },
    ])
    expect(CostFlows.tokens(events, DEFAULT_CONFIG).columns[0].map((n) => n.label)).toEqual(['building', 'testing', 'exploring and planning'])
  })

  test('a long gap inside a request is a pause; the wait before a new request is not', () => {
    const idle = DEFAULT_CONFIG.thresholds.idleMs
    const ask = (id: string, ts: number) => CostFixture.ev({ id, ts, event_type: 'user_prompt', raw_tool: '', prompt_tag: 'new_request', intent: 'add a page' })
    const step = (id: string, ts: number) => CostFixture.ev({ id, ts })
    const paused = [ask('p1', 1000), step('a', 2000), step('b', 2000 + idle * 2)]
    expect(CostFlows.time(paused, DEFAULT_CONFIG).time).toMatchObject({ pausesN: 1, pausesMs: idle * 2 })
    const waited = [ask('p1', 1000), step('a', 2000), ask('p2', 2000 + idle * 2)]
    expect(CostFlows.time(waited, DEFAULT_CONFIG).time).toMatchObject({ pausesN: 0, pausesMs: 0 })
  })

  test('time flows sum to ActiveTime, the same total Compare uses', () => {
    const data = makeReportFixture()
    const set = CostFlows.time(data.events, data.config)
    const side = BeforeAfterModel.figures(data.events, data.config)
    expect(set.total).toBe(Math.round(side.activeMsPerTask * side.measured.time))
    expect(set.total).toBeGreaterThan(0)
    for (const sum of columnSums(set)) expect(Math.round(sum)).toBe(set.total)
    expect(set.columns[0].some((n) => n.id === 'you')).toBe(true)
    expect(set.time!.youMs).toBeGreaterThan(0)
  })

  test('time that does not add up to active time throws', () => {
    const tasks = [{ key: 's/t', name: 'a', firstEventId: 'e1', failing: false, finished: true, total: 0 }]
    expect(() => CostFlows.assemble('time', [{ task: 's/t', activity: 'Build', v: 100 }], tasks, 150, DEFAULT_CONFIG)).toThrow(/active time/)
    expect(() => CostFlows.assemble('time', [{ task: 's/t', activity: 'Build', v: 150 }], tasks, 150, DEFAULT_CONFIG)).not.toThrow()
  })

  test('a task where one step ran 3 times and failed twice counts as a step that kept failing', () => {
    const events = CostFixture.events([
      { id: 'a', name: 'loops', stages: { Build: 100 }, finished: true, failing: true },
      { id: 'b', name: 'smooth', stages: { Build: 100 }, finished: true, failing: false },
      { id: 'c', name: 'stuck', stages: { Build: 100 }, finished: false, failing: false },
    ])
    const set = CostFlows.tokens(events, DEFAULT_CONFIG)
    const byName = new Map(set.tasks.map((t) => [t.name, t]))
    expect([byName.get('loops')!.failing, byName.get('loops')!.finished]).toEqual([true, true])
    expect([byName.get('smooth')!.failing, byName.get('smooth')!.finished]).toEqual([false, true])
    expect([byName.get('stuck')!.failing, byName.get('stuck')!.finished]).toEqual([false, false])
  })
})
