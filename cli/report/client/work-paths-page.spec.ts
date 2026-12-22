import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { WorkPathsPage } from './work-paths-page'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

function makeRegistry(): DefaultPages {
  return DefaultPages.create()
    .register('work', 'paths', (host, ctx) => WorkPathsPage.render(host, ctx))
}

function renderAt(hash: string, data: ReportData = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, makeRegistry())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  store = new Map()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  g.location = { hash: '#work/paths' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('WorkPathsPage', () => {
  test('renders board 09 headline, subtitle, toggle, dot counts, table columns, and footer hint', () => {
    const root = renderAt('#work/paths')
    expect(root.textContent).toContain('tasks ended in a commit with nothing left failing.')
    expect(root.textContent).toContain('were corrected and')
    expect(root.textContent).toContain('left failing.')
    expect(root.textContent).toContain('A task starts at your prompt and ends at the next one. Its path is what was done in between. Tasks done the same way share a row.')
    expect(root.textContent).toContain('Key steps compare changing, testing and committing only.')
    expect(root.textContent).toContain('Corrected')
    expect(root.textContent).toContain('Left failing')
    expect(root.textContent).toContain('Committed')
    expect(root.textContent).toContain('No signal')
    for (const col of ['Path, and a task that took it', 'Tasks', 'Mean time', 'Went round again', 'How they ended']) {
      expect(root.textContent).toContain(col)
    }
    expect(root.textContent).toContain('Opening a row lists its tasks by their first prompt, each linking to the Tasks.')
    expect(root.textContent).not.toContain('Variants')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('toggles between Key steps and Detailed and recomputes path rows', () => {
    const root = renderAt('#work/paths')
    const keyBtn = all(root, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'paths:key')[0]
    const detailedBtn = all(root, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'paths:detailed')[0]
    expect(keyBtn.attributes['aria-pressed']).toBe('true')
    const keyRows = cls(root, 'tm-path-row').length

    detailedBtn.dispatch('click')
    expect(detailedBtn.attributes['aria-pressed']).toBe('true')
    const detailedRows = cls(root, 'tm-path-row').length
    expect(detailedRows).toBeGreaterThanOrEqual(keyRows)
    expect(root.textContent).toContain('Stage changes and back-to-back repeats are left out when paths are compared.')
  })

  test('shows too few to judge when path count is below config.thresholds.tooFew', () => {
    const base = makeReportFixture()
    const data = makeReportFixture({
      config: { ...base.config, thresholds: { ...base.config.thresholds, tooFew: 10 } },
    })
    const root = renderAt('#work/paths', data)
    expect(root.textContent).toContain('too few to judge')
  })

  test('expanding a path links each task to #work/tasks?task=<id>', () => {
    const root = renderAt('#work/paths')
    const taskLinks = all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/tasks?task='))
    expect(taskLinks.length).toBeGreaterThan(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders hostile prompts strictly as literal text', () => {
    const hostile = '<script>alert(1)</script>"><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const events = base.events.map((e, i) => (i === 0 ? { ...e, intent: hostile } : e))
    const root = renderAt('#work/paths', makeReportFixture({ events }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })
})
