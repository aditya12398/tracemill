import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { SideFigures } from '../before-after-model'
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
const row = (id: CompareRow['id'], label: string): CompareRow => ({ id, label, aText: '1,500', bText: '2,160' } as CompareRow)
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

  test('tasks are read from the events by task id', () => {
    expect(PerTaskPane.tasks([], DEFAULT_CONFIG)).toEqual([])
  })
})
