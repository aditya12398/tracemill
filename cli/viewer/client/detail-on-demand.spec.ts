import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const demo = DemoData.build()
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
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const control = (root: FakeNode, name: string): FakeNode => all(root, (n) => n.attributes['data-control'] === name)[0]

function app(hash: string, data: ShellData = { ...demo, truncated: null }): FakeNode {
  g.location = { hash }
  const root = new FakeDocument(['app']).createElement('div')
  Shell.render(root as unknown as HTMLElement, data)
  return root
}

function prompt(i: number, task: string, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return { ...demo.events[0], id: `p${i}`, task_id: task, ts: demo.events[0].ts + i * 1000, ...over }
}

describe('flags board', () => {
  test('says each finding in words as well', () => {
    const block = cls(app('#flags'), 'finding-block')[0]
    expect(cls(block, 'finding-say')[0].textContent.split(' ').length).toBeGreaterThan(3)
  })

  test('lists problems before time away', () => {
    const kinds = cls(app('#flags'), 'finding-block').map((b) => cls(b, 'kind')[0].textContent)
    const firstWait = kinds.findIndex((k) => k.endsWith('wait'))
    if (firstWait >= 0) {
      expect(firstWait).toBeGreaterThan(0)
      expect(kinds.slice(firstWait).every((k) => k.endsWith('wait'))).toBe(true)
    } else {
      // Initial 25-row Flags page is entirely problems (before any waits)
      expect(kinds.length).toBeGreaterThan(0)
      expect(kinds.every((k) => !k.endsWith('wait'))).toBe(true)
    }
  })

  test('one kind can be shown on its own', () => {
    const root = app('#flags')
    const total = cls(root, 'finding-block').length
    control(root, 'kind:rework').dispatch('click')
    const rework = cls(root, 'finding-block')
    expect(rework.length).toBeGreaterThan(0)
    expect(rework.length).toBeLessThan(total)
    expect(rework.every((b) => cls(b, 'kind')[0].textContent === 'Rework')).toBe(true)
    expect(cls(root, 'detail-title')[0].textContent).toBe(cls(rework[0], 'finding-title')[0].textContent)
    control(root, 'kind:all').dispatch('click')
    expect(cls(root, 'finding-block').length).toBe(total)
  })

  test('an event link says what the event was', () => {
    const link = cls(app('#flags'), 'step')[0]
    expect(link.textContent.length).toBeGreaterThan(5)
  })
})

describe('proposals', () => {
  test('show one line each until opened', () => {
    const card = cls(app('#proposals'), 'proposal')[0]
    expect(card.nodeName).toBe('details')
    expect(card.attributes.open).toBeUndefined()
    const summary = card.children[0]
    expect(summary.nodeName).toBe('summary')
    expect(all(summary, (n) => n.nodeName === 'textarea').length).toBe(0)
    expect(all(card, (n) => n.nodeName === 'textarea').length).toBe(1)
  })
})

describe('variants', () => {
  // a server each, so that the twelve paths differ in their steps and not merely in how often one repeats
  const tools = Array.from({ length: 12 }, (_, i) => `mcp__server${i}__run`)
  const events = [
    ...['a', 'b'].flatMap((task, i) => [prompt(i * 10, task)]),
    ...tools.flatMap((raw_tool, i) => [prompt(100 + i * 10, `once${i}`), prompt(101 + i * 10, `once${i}`, { event_type: 'tool_call', raw_tool, command_head: `c${i}` })]),
  ]
  const data: ShellData = { caseName: 'v', events, config: DEFAULT_CONFIG, truncated: null }

  test('folds the paths taken only once behind a button when there are many', () => {
    const root = app('#variants', data)
    control(root, 'paths:detailed').dispatch('click')
    expect(cls(root, 'variant').length).toBe(1)
    const more = control(root, 'show-once')
    expect(more.textContent).toBe('Show 12 paths taken once')
    more.dispatch('click')
    expect(cls(root, 'variant').length).toBe(13)
  })

  test('shows everything when there are only a few', () => {
    expect(control(app('#variants', { ...data, events: events.slice(0, 8) }), 'show-once')).toBeUndefined()
  })
})

describe('agent runs', () => {
  test('dates the ends of the time axis when the runs span days', () => {
    const labels = cls(app('#agents'), 'axis-label').map((n) => n.textContent)
    expect(labels.length).toBe(2)
    for (const l of labels) expect(l).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d\d:\d\d$/)
  })
})
