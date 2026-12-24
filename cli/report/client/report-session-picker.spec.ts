import { afterEach, beforeEach, expect, test } from 'bun:test'

import type { SessionRow } from '../../viewer/client/session-list'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { ReportSessionPicker } from './report-session-picker'
import { ReportState } from './report-state'

const g = globalThis as { document?: unknown; localStorage?: unknown }
let saved: [unknown, unknown]
let applied: string[][]
let panel: FakeNode

const row = (id: string): SessionRow => ({ id, name: `work ${id}`, branch: '', start: 0, events: 10, ms: 60_000 }) as SessionRow
const find = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => find(c, pred))]
const boxes = (): FakeNode[] => find(panel, (n) => n.attributes.type === 'checkbox')
const button = (label: string): FakeNode => find(panel, (n) => n.nodeName.toLowerCase() === 'button' && n.textContent === label)[0]!

/** what a browser does when the box itself is clicked: flip it, send the click, then the change */
function tick(box: FakeNode, on: boolean): void {
  ;(box as unknown as { checked: boolean }).checked = on
  box.dispatch('click')
  box.dispatch('change')
}

beforeEach(() => {
  saved = [g.document, g.localStorage]
  g.document = new FakeDocument([])
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  applied = []
  panel = new FakeNode('div')
  new ReportSessionPicker([row('a'), row('b'), row('c')], [], 'demo', new ReportState(), (ids) => applied.push(ids)).render(panel as unknown as HTMLElement)
})
afterEach(() => { [g.document, g.localStorage] = saved })

test('ticking one box after Clear picks that session', () => {
  button('Clear').dispatch('click')
  tick(boxes()[1]!, true)
  expect(panel.textContent).toContain('1 session · 10 events')
  button('Show as one process').dispatch('click')
  expect(applied).toEqual([['b']])
})

test('unticking one box leaves the others', () => {
  tick(boxes()[0]!, false)
  expect(panel.textContent).toContain('2 sessions · 20 events')
  button('Show as one process').dispatch('click')
  expect(applied).toEqual([['b', 'c']])
})

test('with nothing ticked the button is off and does not show every session', () => {
  button('Clear').dispatch('click')
  expect(button('Show as one process').attributes.disabled).toBeDefined()
  button('Show as one process').dispatch('click')
  expect(applied).toEqual([])
  tick(boxes()[2]!, true)
  expect(button('Show as one process').attributes.disabled).toBeUndefined()
})
