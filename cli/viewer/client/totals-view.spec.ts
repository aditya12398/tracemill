import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Shell } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'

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

const all = (n: FakeNode, p: (x: FakeNode) => boolean): FakeNode[] => [...(p(n) ? [n] : []), ...n.children.flatMap((c) => all(c, p))]
const cls = (n: FakeNode, name: string): FakeNode[] => all(n, (x) => (x.attributes.class ?? '').split(' ').includes(name))
const app = (hash: string): FakeNode => {
  g.location = { hash }
  const root = new FakeDocument(['app']).createElement('div')
  Shell.render(root as unknown as HTMLElement, { ...demo, truncated: null })
  return root
}
const names = (root: FakeNode): string[] => cls(root, 'total-row').map((r) => r.children[0].textContent)
const times = (root: FakeNode): number[] => cls(root, 'total-row').map((r) => Number(r.attributes['data-ms']))
const pick = (root: FakeNode, dim: string): void => all(root, (x) => x.attributes['data-control'] === `totals:${dim}`)[0].dispatch('click')

describe('Usage tab', () => {
  test('is named for what it shows', () => {
    expect(all(app('#totals'), (x) => x.nodeName === 'a' && x.attributes.href === '#totals')[0].textContent).toBe('Usage')
  })

  test('has its own tab, and the table is no longer under Flags', () => {
    expect(all(app('#totals'), (x) => x.nodeName === 'a' && x.attributes.href === '#totals').length).toBe(1)
    expect(cls(app('#flags'), 'cost-row').length).toBe(0)
    expect(cls(app('#flags'), 'total-row').length).toBe(0)
  })

  test('shows one breakdown at a time, longest first, with its share of the time', () => {
    const root = app('#totals')
    expect(names(root)).toContain('Think')
    expect(names(root)).toContain('Waiting for your prompt')
    expect(times(root)).toEqual([...times(root)].sort((a, b) => b - a))
    expect(cls(root, 'total-bar').length).toBe(names(root).length)
    expect(cls(root, 'total-share')[0].textContent).toMatch(/^\d+%$/)
  })

  test('the other breakdowns are a switch away', () => {
    const root = app('#totals')
    pick(root, 'stage')
    expect(names(root)).toContain('Test')
    pick(root, 'agent_type')
    expect(names(root)).toContain('main')
    pick(root, 'model')
    expect(names(root).length).toBeGreaterThan(0)
  })
})
