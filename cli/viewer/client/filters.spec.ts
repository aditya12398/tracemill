import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'
import { EventFilter } from '../../../hooks/process/analysis/event-filter'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'

const demo = DemoData.build()
const data = (): ShellData => ({ ...demo, truncated: null })
const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown }
let saved: [unknown, unknown, unknown]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage] = saved
})

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const control = (root: FakeNode, name: string): FakeNode => all(root, (n) => n.attributes['data-control'] === name)[0]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))

function app(hash: string): FakeNode {
  g.location = { hash }
  const root = new FakeDocument(['app']).createElement('div')
  Shell.render(root as unknown as HTMLElement, data())
  return root
}

describe('task tags', () => {
  test('a tag keeps the whole of every task that has it', () => {
    const corrected = EventFilter.apply(demo.events, { tags: ['correction'] })
    const tasks = new Set(corrected.map(TaskTags.key))
    expect(tasks.size).toBe(3)
    expect(corrected.length).toBe(demo.events.filter((e) => tasks.has(TaskTags.key(e))).length)
    expect(corrected.some((e) => e.event_type === 'tool_call')).toBe(true)
  })

  test('several tags keep tasks with any of them', () => {
    const one = EventFilter.apply(demo.events, { tags: ['commit'] }).length
    const two = EventFilter.apply(demo.events, { tags: ['commit', 'correction'] }).length
    expect(two).toBeGreaterThanOrEqual(one)
  })

  test('counts the tasks behind each tag', () => {
    const counts = TaskTags.counts(demo.events)
    expect(counts.correction).toBe(3)
    expect(counts.commit).toBeGreaterThan(0)
  })
})

describe('filter row', () => {
  test('keeps the filters in a panel behind one button', () => {
    const root = app('#graph')
    const panel = cls(root, 'filter-panel')[0]
    expect(panel.attributes.hidden).toBeDefined()
    control(root, 'filters').dispatch('click')
    expect(cls(root, 'filter-panel')[0].attributes.hidden).toBeUndefined()
    expect(all(panel, (n) => n.attributes['data-control'] === 'tag:correction').length).toBe(1)
  })

  test('a tag shows as a chip, narrows the graph, and the chip removes it', () => {
    const root = app('#graph')
    const events = (): string => cls(root, 'side')[0].textContent
    const before = events()
    control(root, 'tag:correction').dispatch('click')
    expect(events()).not.toBe(before)
    expect(cls(root, 'chip-active').map((c) => c.textContent)).toEqual(['Corrections ✕'])
    cls(root, 'chip-active')[0].dispatch('click')
    expect(cls(root, 'chip-active').length).toBe(0)
    expect(events()).toBe(before)
  })

  test('applies to the other tabs too, and the panel stays open while picking', () => {
    const root = app('#variants')
    const rows = cls(root, 'variant').length
    control(root, 'filters').dispatch('click')
    control(root, 'tag:correction').dispatch('click')
    expect(cls(root, 'variant').length).toBeLessThan(rows)
    expect(cls(root, 'filter-panel')[0].attributes.hidden).toBeUndefined()
  })

  test('reset clears everything', () => {
    const root = app('#variants')
    const rows = cls(root, 'variant').length
    control(root, 'tag:correction').dispatch('click')
    control(root, 'reset-filters').dispatch('click')
    expect(cls(root, 'variant').length).toBe(rows)
  })

  test('says so when nothing matches', () => {
    const root = app('#variants')
    const stage = control(root, 'stage') as unknown as { value: string }
    stage.value = 'Ship'
    control(root, 'stage').dispatch('change')
    const actor = control(root, 'actor') as unknown as { value: string }
    actor.value = 'kb-lookup'
    control(root, 'actor').dispatch('change')
    expect(root.textContent).toContain('No events match these filters.')
  })

  test('a click on the page behind closes an open panel', () => {
    const root = app('#graph')
    control(root, 'filters').dispatch('click')
    cls(root, 'graph')[0].dispatch('click')
    expect(cls(root, 'filter-panel')[0].attributes.hidden).toBeDefined()
  })

  test('view options sit in their own panel, on the graph only', () => {
    expect(control(app('#graph'), 'view')).toBeDefined()
    expect(control(app('#variants'), 'view')).toBeUndefined()
    expect(control(app('#variants'), 'layout')).toBeUndefined()
  })
})

describe('flags board', () => {
  test('clicking a finding shows that finding', () => {
    const root = app('#flags')
    const title = (): string => cls(root, 'detail-title')[0].textContent
    const blocks = cls(root, 'finding-block')
    const other = blocks.find((b) => cls(b, 'finding-title')[0].textContent !== title())!
    other.dispatch('click')
    expect(title()).toBe(cls(other, 'finding-title')[0].textContent)
    expect((other.attributes.class ?? '')).toContain('selected')
  })
})
