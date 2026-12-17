import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'

const demo = DemoData.build()
const data = (): ShellData => ({ ...demo, truncated: null })
const tasks = new Set(demo.events.map(TaskTags.key)).size
const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown }
let saved: [unknown, unknown, unknown]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
  g.location = { hash: '#timeline' }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage] = saved
})

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const control = (root: FakeNode, name: string): FakeNode => all(root, (n) => n.attributes['data-control'] === name)[0]

function app(): FakeNode {
  const root = new FakeDocument(['app']).createElement('div')
  Shell.render(root as unknown as HTMLElement, data())
  return root
}

function search(root: FakeNode, text: string): void {
  const box = control(root, 'search')
  box.value = text
  box.dispatch('input')
}

describe('timeline', () => {
  test('is a tab', () => {
    expect(cls(app(), 'tab').map((t) => t.textContent)).toContain('Timeline')
  })

  test('shows one line per task, in order, with its prompt', () => {
    const rows = cls(app(), 'task')
    expect(rows.length).toBe(tasks)
    const first = demo.events.find((e) => e.event_type === 'user_prompt')!
    expect(cls(rows[0], 'task-title')[0].textContent).toBe(first.intent)
  })

  test('keeps a task’s events folded until it is opened', () => {
    const root = app()
    const row = cls(root, 'task')[0]
    expect(cls(row, 'task-event').length).toBe(0)
    cls(row, 'task-head')[0].dispatch('click')
    const events = cls(row, 'task-event')
    expect(events.length).toBeGreaterThan(1)
    expect(events[0].attributes.href).toStartWith('#event/')
    cls(row, 'task-head')[0].dispatch('click')
    expect(cls(row, 'task-event').length).toBe(0)
  })

  test('an opened task stays open when the reader comes back', () => {
    const root = app()
    cls(cls(root, 'task')[0], 'task-head')[0].dispatch('click')
    Shell.render(root as unknown as HTMLElement, data())
    expect(cls(cls(root, 'task')[0], 'task-event').length).toBeGreaterThan(1)
  })

  test('search narrows the tasks and says when none match', () => {
    const root = app()
    search(root, 'pytest')
    const some = cls(root, 'task').length
    expect(some).toBeGreaterThan(0)
    expect(some).toBeLessThan(tasks)
    search(root, 'no such thing anywhere')
    expect(cls(root, 'task').length).toBe(0)
    expect(root.textContent).toContain('No tasks match')
  })

  test('marks what happened in a task, and the filters apply', () => {
    const root = app()
    expect(cls(root, 'tag-correction').length).toBeGreaterThan(0)
    control(root, 'tag:correction').dispatch('click')
    expect(cls(root, 'task').length).toBe(3)
  })

  test('a long log is shown in pages', () => {
    const many = Array.from({ length: 90 }, (_, i) => ({ ...demo.events[0], id: `x${i}`, task_id: `t${i}`, ts: demo.events[0].ts + i }))
    const root = new FakeDocument(['app']).createElement('div')
    Shell.render(root as unknown as HTMLElement, { ...data(), events: many })
    expect(cls(root, 'task').length).toBe(40)
    control(root, 'more-tasks').dispatch('click')
    expect(cls(root, 'task').length).toBe(80)
  })
})
