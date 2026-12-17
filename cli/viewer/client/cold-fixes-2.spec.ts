import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { ReportSummary } from './report-summary'
import { Shell, type ShellData } from './shell'
import { STYLE } from './style'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'
import { EventFilter } from '../../../hooks/process/analysis/event-filter'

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

function app(hash: string, root = new FakeDocument(['app']).createElement('div')): FakeNode {
  g.location = { hash }
  Shell.render(root as unknown as HTMLElement, data())
  return root
}

describe('one drop-down at a time', () => {
  const shut = (root: FakeNode, name: string): boolean => cls(root, name)[0].attributes.hidden !== undefined

  test('opening Sessions closes Filters, and the other way round', () => {
    const root = app('#overview')
    control(root, 'filters').dispatch('click')
    control(root, 'sessions').dispatch('click')
    expect([shut(root, 'filter-panel'), shut(root, 'sessions-panel')]).toEqual([true, false])
    control(root, 'filters').dispatch('click')
    expect([shut(root, 'filter-panel'), shut(root, 'sessions-panel')]).toEqual([false, true])
  })
})

describe('under a stage filter', () => {
  const only = (stage: string) => ({ ...demo, log: demo.events, events: EventFilter.apply(demo.events, { stages: [stage] }) })

  test('each stage is given the same time as with no filter', () => {
    const whole = ReportSummary.of(demo)
    for (const { stage, ms } of whole.stages) {
      expect([stage, ReportSummary.of(only(stage)).activeMs]).toEqual([stage, ms])
    }
  })

  test('a task keeps its title though its prompt is filtered out', () => {
    for (const line of ReportSummary.of(only('Test')).taskLines) expect(line.prompt).not.toBe('')
    const root = app('#overview')
    control(root, 'filters').dispatch('click')
    const select = control(root, 'stage')
    select.value = 'Test'
    select.dispatch('change')
    app('#timeline', root)
    const titles = cls(root, 'task-title').map((t) => t.textContent)
    expect(titles.length).toBeGreaterThan(0)
    expect(titles).not.toContain('Work with no prompt recorded')
  })
})

describe('the graph after a group is opened', () => {
  test('is not left faded by a step that is no longer drawn', () => {
    const root = app('#graph')
    cls(root, 'node').find((n) => n.attributes['data-node'] === 'Think')!.dispatch('click')
    const open = all(root, (n) => n.textContent.includes('Expand into') && (n.attributes.class ?? '') === 'expand')[0]
    open.dispatch('click')
    expect(cls(root, 'node').filter((n) => n.attributes.opacity !== undefined)).toEqual([])
    expect(cls(root, 'flow-edge').filter((n) => n.attributes.opacity !== undefined)).toEqual([])
  })
})

describe('a proposal', () => {
  const area = (root: FakeNode): FakeNode => cls(root, 'proposal-text')[0]

  test('keeps the words you edited across a change of tab', () => {
    const root = app('#proposals')
    area(root).value = 'My own wording.'
    area(root).dispatch('input')
    app('#overview', root)
    app('#proposals', root)
    expect(area(root).value).toBe('My own wording.')
  })

  test('with no words in it, gives no command to copy', () => {
    const root = app('#proposals')
    const copy = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Copy apply command')[0]
    area(root).value = '   '
    area(root).dispatch('input')
    copy.dispatch('click')
    expect(all(root, (n) => n.textContent === 'Write the rule first: there is nothing to apply.').length).toBeGreaterThan(0)
  })
})

describe('small things', () => {
  test('an unknown outcome is left blank in a step’s event list', () => {
    const root = app('#events/Prompt')
    const rows = cls(root, 'row')
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.textContent).not.toContain('unknown')
  })

  test('a drop-down has one arrow, the browser’s own', () => {
    expect(cls(app('#overview'), 'caret')).toEqual([])
  })

  test('breadcrumb separators sit on the line of the links', () => {
    expect(/\n\.crumbs \{[^}]*align-items: baseline/.test(STYLE)).toBe(true)
  })

  test('the dates of the agent axis have room to stand apart', () => {
    for (const line of STYLE.split('\n').filter((l) => l.startsWith('.agent-head, .agent-row, .agent-axis { display: grid'))) {
      expect(line).toContain('minmax(14em, 2fr)')
    }
  })
})
