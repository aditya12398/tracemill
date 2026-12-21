import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FlowLayout } from './flow-layout'
import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'

const demo = DemoData.build()
const data = (): ShellData => ({ ...demo, truncated: null })
const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  store = new Map()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
  g.window = undefined
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const control = (root: FakeNode, name: string): FakeNode => all(root, (n) => n.attributes['data-control'] === name)[0]
const links = (root: FakeNode): FakeNode[] => all(root, (n) => n.nodeName === 'a')

function go(root: FakeNode, hash: string): FakeNode {
  g.location = { hash }
  Shell.render(root as unknown as HTMLElement, data())
  return root
}
function app(hash: string): FakeNode {
  g.window = {}
  return go(new FakeDocument(['app']).createElement('div'), hash)
}
const press = (key: string): void => (g.window as { onkeydown: (e: { key: string }) => void }).onkeydown({ key })

describe('a selected step', () => {
  const step = (root: FakeNode): FakeNode => cls(root, 'node').find((n) => n.attributes['data-node'] === 'Edit code')!
  const picked = (root: FakeNode): number => cls(root, 'selected').filter((n) => n.attributes['data-node'] !== undefined).length

  test('is cleared by a click beside the graph, by Escape, or by clicking it again', () => {
    for (const clear of [(r: FakeNode) => cls(r, 'graph')[0].dispatch('click'), () => press('Escape'), (r: FakeNode) => step(r).dispatch('click')]) {
      const root = app('#graph')
      step(root).dispatch('click')
      expect(picked(root)).toBe(1)
      clear(root)
      expect(picked(root)).toBe(0)
    }
  })
})

describe('drop-downs', () => {
  const hidden = (root: FakeNode, name: string): boolean => cls(root, name)[0].attributes.hidden !== undefined

  test('Escape closes them', () => {
    const root = app('#graph')
    control(root, 'filters').dispatch('click')
    press('Escape')
    expect(hidden(root, 'filter-panel')).toBe(true)
    control(root, 'sessions').dispatch('click')
    press('Escape')
    expect(hidden(root, 'sessions-panel')).toBe(true)
  })

  test('a click on the page closes the sessions list', () => {
    const root = app('#overview')
    control(root, 'sessions').dispatch('click')
    cls(root, 'graph')[0].dispatch('click')
    expect(hidden(root, 'sessions-panel')).toBe(true)
  })

  test('changing tab closes them', () => {
    const root = app('#graph')
    control(root, 'filters').dispatch('click')
    go(root, '#flags')
    expect(hidden(root, 'filter-panel')).toBe(true)
  })

  test('the rules open with a title and close like the others', () => {
    const root = app('#graph')
    control(root, 'rules').dispatch('click')
    expect(control(root, 'rules-text').textContent).toStartWith('How events are named')
    press('Escape')
    expect(control(root, 'rules-text').textContent).toBe('')
  })
})

describe('evidence', () => {
  test('"N more steps" shows the rest without choosing something else', () => {
    const root = app('#flags')
    const more = cls(root, 'steps-more')[0]
    const box = more.parentNode!
    const before = links(box).length
    const n = Number(/\d+/.exec(more.textContent)![0])
    more.dispatch('click')
    expect(links(box).length).toBe(before + n)
    expect(cls(box, 'steps-more').length).toBe(0)
  })
})

describe('flags wording', () => {
  test('the proposal heading sits with the proposal; no "0 runs"; no "1 findings"', () => {
    const root = app('#flags')
    control(root, 'kind:context_break').dispatch('click')
    expect(root.textContent).not.toContain('0 runs')
    expect(root.textContent).not.toContain('1 findings')
    expect(root.textContent).not.toContain('0ms of flagged time')
    const pane = cls(root, 'finding-detail')[0]
    expect(pane.children.indexOf(cls(pane, 'proposal-head')[0])).toBeGreaterThan(pane.children.indexOf(cls(pane, 'steps')[0]))
  })
})

describe('overview', () => {
  test('every number leads somewhere', () => {
    const figures = cls(app('#overview'), 'figure')
    expect(figures.map((f) => f.nodeName)).toEqual(['a', 'a', 'a', 'a', 'a', 'a'])
  })

  test('a stage leads to its events', () => {
    const root = app('#overview')
    cls(root, 'stage-row')[0].dispatch('click')
    go(root, '#timeline')
    expect(cls(root, 'chip-active')[0].textContent).toStartWith('Stage: ')
  })

  test('the folded middle of a long path opens', () => {
    const root = app('#overview')
    const more = cls(root, 'path-more')[0]
    const line = more.parentNode!
    const before = line.textContent.split('→').length
    more.dispatch('click')
    expect(line.textContent.split('→').length).toBeGreaterThan(before)
  })

  test('counts every problem the Flags tab lists', () => {
    const headline = cls(app('#overview'), 'headline')[0].textContent
    const root = app('#flags')
    const problems = cls(root, 'finding-block').filter((b) => !cls(b, 'kind')[0].textContent.endsWith('wait')).length
    // DemoData now produces more than the 25-row initial Flags page cap; headline counts all non-wait problems
    const match = headline.match(/(\d+) problems to look at/)
    expect(match).not.toBeNull()
    expect(Number(match![1])).toBeGreaterThanOrEqual(problems)
  })
})

describe('dismissing a suggestion', () => {
  test('can be undone, and says why the list is empty', () => {
    const root = app('#proposals')
    const count = cls(root, 'proposal').length
    all(root, (n) => n.nodeName === 'button' && n.textContent === 'Dismiss')[0].dispatch('click')
    expect(cls(root, 'proposal').length).toBe(count - 1)
    if (count === 1) expect(go(root, '#overview').textContent).toContain('dismissed')
    go(root, '#proposals')
    control(root, 'restore').dispatch('click')
    expect(cls(root, 'proposal').length).toBe(count)
  })
})

describe('event pages', () => {
  const id = demo.events.find((e) => e.event_type === 'tool_call')!.id

  test('each crumb leads to what it names', () => {
    const crumbs = links(cls(app(`#event/${id}`), 'crumbs')[0])
    expect(crumbs.map((c) => c.attributes.href)).toEqual(['#overview', '#timeline', '#timeline', '#graph', '#graph'])
  })

  test('the session crumb opens its task in the timeline', () => {
    const root = app(`#event/${id}`)
    links(cls(root, 'crumbs')[0])[2].dispatch('click')
    go(root, '#timeline')
    expect(cls(root, 'task-event').length).toBeGreaterThan(0)
  })
})

describe('a node’s events', () => {
  test('say what each one was', () => {
    const root = app('#events/Edit%20code')
    expect(cls(root, 'detail-list')[0].textContent).toContain('Edit src/')
  })
})

describe('flow layout', () => {
  test('every step after the first keeps its strongest way in, however rare', () => {
    const node = (nid: string, position: number) => ({ id: nid, label: nid, position, count: 10, group: nid, failed: 0, loops: 0, meanMs: 0, tokens: 0 })
    const edge = (from: string, to: string, count: number) => ({ from, to, count, meanMs: 0 })
    const graph = { nodes: [node('a', 0), node('b', 1), node('c', 2)], edges: [edge('a', 'b', 100), edge('a', 'c', 1)] }
    const drawn = FlowLayout.place(graph as never, null).edges.map((e) => `${e.from}>${e.to}`)
    expect(drawn).toContain('a>c')
  })
})
