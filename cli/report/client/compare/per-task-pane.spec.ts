import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { ProcessEvent } from '../../../../hooks/process/event'
import { BeforeAfterModel, type SideFigures } from '../before-after-model'
import type { CompareRow } from './compare-rows'
import { PerTaskPane, type PaneSide } from './per-task-pane'

const g = globalThis as { document?: unknown }
let saved: unknown
beforeEach(() => { saved = g.document; g.document = new FakeDocument([]) })
afterEach(() => { g.document = saved })

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const side = (name: string, outputs: number[]): PaneSide => ({
  name, tasks: outputs.map((o, i) => ({ name: `${name} ${i}`, figures: { tasks: 1, outputPerTask: o } as SideFigures })),
})
const row = (id: CompareRow['id'], label: string): CompareRow => ({ id, label, aText: '1,500', bText: '2,160', verdict: 'worse' } as CompareRow)
const render = (r: CompareRow): FakeNode => PerTaskPane.render(r, side('A side', [900, 900, 900, 900, 900, 4500]), side('B side', [900, 900, 1800, 1800, 5400]), String) as unknown as FakeNode

describe('PerTaskPane', () => {
  test('one dot per task per side, the median ticked and one line relating it to the average', () => {
    const pane = render(row('output', 'Tokens per task'))
    const dots = all(pane, (n) => n.nodeName === 'circle')
    expect(dots.filter((d) => d.attributes.class!.endsWith(' a')).length).toBe(6)
    expect(dots.filter((d) => d.attributes.class!.endsWith(' b')).length).toBe(5)
    expect(dots[0]!.textContent).toBe('A side 0: 900 output tokens.')
    expect(all(pane, (n) => n.nodeName === 'rect').length).toBe(2)
    expect(pane.textContent).toContain('The middle task used twice the tokens in B. The bar on the left compares averages: 1,500 and 2,160.')
  })

  test('a row with no per-task value says so in one line, with no dots', () => {
    const pane = render(row('finish', 'Tasks finished'))
    expect(pane.textContent).toContain('Tasks finished is a share of a side’s tasks, so there is no value per task to plot.')
    expect(all(pane, (n) => n.nodeName === 'circle').length).toBe(0)
  })

  test('a tall stack stays inside the plot', () => {
    const pane = PerTaskPane.render(row('output', 'Tokens per task'), side('A', Array(400).fill(900)), side('B', [900]), String) as unknown as FakeNode
    for (const d of all(pane, (n) => n.nodeName === 'circle')) expect(Number(d.attributes.cy)).toBeGreaterThanOrEqual(0)
  })

  test('a task with nothing logged is left out of the dots and the median, and counted', () => {
    const pane = PerTaskPane.render(row('output', 'Tokens per task'), side('A', [0, 0, 900]), side('B', [1800, 0]), String) as unknown as FakeNode
    expect(all(pane, (n) => n.nodeName === 'circle').map((d) => d.textContent)).toEqual(['A 2: 900 output tokens.', 'B 0: 1800 output tokens.'])
    expect(pane.textContent).toContain('3 tasks not measured')
    expect(pane.textContent).toContain('The middle task used twice the tokens in B.')
    const one = PerTaskPane.render(row('output', 'Tokens per task'), side('A', [0, 900]), side('B', [900]), String) as unknown as FakeNode
    expect(one.textContent).toContain('1 task not measured')
  })

  test('a row that reads not measured says so, with no dots', () => {
    const missing = { ...row('output', 'Tokens per task'), verdict: 'missing' } as CompareRow
    const pane = PerTaskPane.render(missing, side('A', [900]), side('B', [0]), String) as unknown as FakeNode
    expect(pane.textContent).toContain('Tokens per task: not measured.')
    expect(all(pane, (n) => n.nodeName === 'circle').length).toBe(0)
  })

  test('the averages sentence names the bar only where the row draws one', () => {
    const text = (r: CompareRow, bars: boolean): string =>
      (PerTaskPane.render(r, side('A', [900]), side('B', [900]), String, bars) as unknown as FakeNode).textContent
    expect(text({ ...row('output', 'T'), verdict: 'worse' } as CompareRow, true)).toContain('The bar on the left compares averages')
    expect(text({ ...row('output', 'T'), verdict: 'same' } as CompareRow, true)).toContain('The row on the left compares averages')
    expect(text({ ...row('output', 'T'), verdict: 'worse' } as CompareRow, false)).not.toContain('compares averages')
  })

  test('the two value labels do not sit on each other at the right edge', () => {
    const pane = PerTaskPane.render(row('output', 'T'), side('A', [299_000_000, 299_000_000, 300_000_000]), side('B', [1]), (n) => n.toLocaleString('en-US')) as unknown as FakeNode
    const [mid, max] = all(pane, (n) => n.nodeName === 'text').slice(0, 2).map((t) => Number(t.attributes.x))
    expect(max! - mid!).toBeGreaterThanOrEqual(96)
  })

  test('the pane measures the same tasks as the average, and its times add up to the side total', () => {
    const at = (task: string, ts: number): ProcessEvent => ({
      v: 1, id: `${ts}`, ts, run_id: 'r', session_id: 's', task_id: task, case: 'c', stage: 'Build', event_type: 'tool_call', raw_tool: 'Edit', command_head: '',
      command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
      tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
    }) as ProcessEvent
    // t2 is one event between two others: the time on each side of it is part of the request
    const events = [at('t1', 0), at('t1', 2_000), at('t2', 6_000), at('t3', 16_000), at('t3', 17_000)]
    const times = PerTaskPane.tasks(events, DEFAULT_CONFIG).map((t) => t.figures.activeMsPerTask)
    const side = BeforeAfterModel.figures(events, DEFAULT_CONFIG)
    expect(times).toEqual([4_000, 7_000, 6_000])
    expect(side.measured.time).toBe(times.filter((t) => t > 0).length)
    expect(times.reduce((n, t) => n + t, 0)).toBe(side.activeMsPerTask * side.measured.time)
  })

  test('tasks are read from the events by task id', () => {
    expect(PerTaskPane.tasks([], DEFAULT_CONFIG)).toEqual([])
  })
})
