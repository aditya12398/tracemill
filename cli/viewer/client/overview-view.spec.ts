import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'

const demo = DemoData.build()
const data = (): ShellData => ({ ...demo, truncated: null })
const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; navigator?: unknown }
let saved: [unknown, unknown, unknown]
let copied = ''

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
  g.location = { hash: '#overview' }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: (text: string) => { copied = text; return Promise.resolve() } } } })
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

describe('overview', () => {
  test('is the first tab', () => {
    expect(cls(app(), 'tab')[0].textContent).toBe('Overview')
  })

  test('opens with one sentence and the numbers behind it', () => {
    const root = app()
    expect(cls(root, 'headline')[0].textContent).toContain('26 tasks over 6 sessions')
    expect(cls(root, 'figure').map((f) => cls(f, 'figure-label')[0].textContent)).toEqual(['active', 'prompts', 'corrections', 'commits', 'steps failed', 'output tokens'])
  })

  test('shows time by stage, what needs attention, what to do next and how the work went', () => {
    const root = app()
    expect(all(root, (n) => n.nodeName === 'h2').map((h) => h.textContent)).toEqual(['Where the time went', 'What to do next', 'What needs attention', 'How the work went'])
    expect(cls(root, 'stage-row').length).toBeGreaterThan(3)
    expect(cls(root, 'attention').length).toBeGreaterThan(0)
    expect(cls(root, 'attention').length).toBeLessThanOrEqual(5)
    expect(cls(root, 'journey').length).toBe(6)
  })

  test('an item needing attention leads to that finding on the Flags tab', () => {
    const root = app()
    const item = cls(root, 'attention')[0]
    expect(item.attributes.href).toBe('#flags')
    const text = cls(item, 'attention-text')[0].textContent
    item.dispatch('click')
    g.location = { hash: '#flags' }
    Shell.render(root as unknown as HTMLElement, data())
    expect(cls(root, 'finding-block').filter((b) => (b.attributes.class ?? '').includes('selected')).length).toBe(1)
    expect(text.length).toBeGreaterThan(0)
  })

  test('the short list shows more than one sort of problem', () => {
    const kinds = cls(app(), 'attention').map((a) => cls(a, 'kind')[0].textContent)
    expect(new Set(kinds).size).toBeGreaterThan(1)
    expect(kinds[0]).toBe('Rework')
  })

  test('a number leads to the tasks behind it', () => {
    const root = app()
    const figure = control(root, 'show:correction')
    expect(figure.attributes.href).toBe('#timeline')
    figure.dispatch('click')
    g.location = { hash: '#timeline' }
    Shell.render(root as unknown as HTMLElement, data())
    expect(cls(root, 'task').length).toBe(3)
  })

  test('hands over the written report, saying that it holds prompt text', async () => {
    const root = app()
    control(root, 'copy-report').dispatch('click')
    await Promise.resolve()
    expect(copied).toStartWith('# Process report: demo-shop')
    expect(control(root, 'download-report').attributes.download).toBe('demo-shop-report.md')
    expect(root.textContent).toContain('prompt text')
  })
})

describe('overview columns', () => {
  test('each column stacks on its own, so a short chart leaves no gap under it', () => {
    const titles = cls(app(), 'overview-col').map((col) => all(col, (n) => n.nodeName === 'h2').map((h) => h.textContent))
    expect(titles).toEqual([['Where the time went', 'What to do next'], ['What needs attention', 'How the work went']])
  })
})
