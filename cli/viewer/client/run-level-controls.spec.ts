import { afterEach, beforeEach, expect, test } from 'bun:test'

import { Controls } from './controls'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

const g = globalThis as { document?: unknown }
let saved: unknown
beforeEach(() => {
  saved = g.document
  g.document = new FakeDocument(['app'])
})
afterEach(() => {
  g.document = saved
})

test('at run level the merge checkbox is disabled with a tooltip, and adds no text to the filter row', () => {
  const root = new FakeDocument(['app']).createElement('div')
  const state = new ViewState()
  Controls.render(root as unknown as HTMLElement, state, { events: [], config: DEFAULT_CONFIG })
  state.set({ level: 'run' })
  const merge = all(root, (n) => n.attributes['data-control'] === 'merge')[0]
  expect(merge.attributes.disabled).toBeDefined()
  expect(merge.attributes.title).toBe('Not available at run level.')
  expect(all(root, (n) => n.attributes['data-control'] === 'merge-hint')[0].textContent).toBe('')
  state.set({ level: 'task' })
  expect(merge.attributes.title).toBeUndefined()
})
