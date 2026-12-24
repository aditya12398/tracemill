import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import type { MustFixRow } from './overview-model'
import { OverviewTopProblems } from './overview-top-problems'

const g = globalThis as unknown as Record<string, unknown>
let saved: [unknown, unknown]

function all(n: FakeNode, f: (m: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (f(n)) out.push(n)
  n.children.forEach((c) => all(c, f, out))
  return out
}
const cls = (n: FakeNode, c: string) => all(n, (m) => String(m.attributes.class ?? '').split(' ').includes(c))

const row = (id: string, over: Partial<MustFixRow> = {}): MustFixRow => ({
  id, title: `Title ${id}`, meta: '33s lost · 3 steps', href: `#problems/causes/${id}`, copy: `fix for ${id}`, ...over,
})

let copied: string[]
beforeEach(() => {
  saved = [g.document, Object.getOwnPropertyDescriptor(globalThis, 'navigator')]
  g.document = new FakeDocument(['app'])
  copied = []
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: (t: string) => { copied.push(t); return Promise.resolve() } } } })
})
afterEach(() => {
  g.document = saved[0]
  Object.defineProperty(globalThis, 'navigator', saved[1] as PropertyDescriptor)
})

describe('OverviewTopProblems', () => {
  test('one row each, numbered, its title linking to its cause', () => {
    const root = OverviewTopProblems.render([row('a'), row('b'), row('c')]) as unknown as FakeNode
    expect(cls(root, 'tm-otp-rank').map((n) => n.textContent)).toEqual(['1', '2', '3'])
    expect(cls(root, 'tm-otp-name').map((n) => n.attributes.href)).toEqual(['#problems/causes/a', '#problems/causes/b', '#problems/causes/c'])
    expect(cls(root, 'tm-otp-stat')[0]!.children[0]!.textContent).toBe('33s lost · 3 steps')
  })

  test('copying puts that row\'s fix on the clipboard and says so once it is there', async () => {
    const root = OverviewTopProblems.render([row('a'), row('b')]) as unknown as FakeNode
    const button = all(root, (n) => n.nodeName === 'button')[1]!
    button.dispatch('click')
    expect(copied).toEqual(['fix for b'])
    expect(button.textContent).not.toBe('Copied')
    for (let i = 0; i < 5; i++) await Promise.resolve()
    expect(button.textContent).toBe('Copied')
  })

  test('a refused clipboard never reads Copied: the fix is shown to copy by hand', async () => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: () => Promise.reject(new Error('denied')) } } })
    const root = OverviewTopProblems.render([row('a')]) as unknown as FakeNode
    const button = all(root, (n) => n.nodeName === 'button')[0]!
    button.dispatch('click')
    for (let i = 0; i < 5; i++) await Promise.resolve()
    expect(button.textContent).not.toBe('Copied')
    expect(cls(root, 'tm-mistake-copy-field').map((n) => n.value)).toEqual(['fix for a'])
  })

  test('nothing to paste: a link to the fix, no copy button', () => {
    const root = OverviewTopProblems.render([row('a', { copy: null })]) as unknown as FakeNode
    expect(all(root, (n) => n.nodeName === 'button')).toHaveLength(0)
    expect(all(root, (n) => n.textContent === 'See the fix ›' && n.attributes.href === '#problems/causes/a')).toHaveLength(1)
  })

  test('nothing found, or nothing read: one calm line, no list', () => {
    const none = OverviewTopProblems.render([]) as unknown as FakeNode
    expect(cls(none, 'tm-otp-row')).toHaveLength(0)
    expect(none.textContent).toContain('No recurring failure modes')
    expect((OverviewTopProblems.render([], true) as unknown as FakeNode).textContent).toContain('Not read.')
  })
})
