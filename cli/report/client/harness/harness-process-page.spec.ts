import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { DefaultPages } from '../default-pages'
import { ReportShell } from '../report-shell'
import { HarnessSample } from './harness-sample'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('HarnessProcessPage', () => {
  test('sample: two flow diagrams, shrank headline, code step list, link to Fixes', () => {
    const root = renderAt('#harness/process?sample=1')
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'flow-diagram').length).toBe(2)
    expect(root.textContent).toContain('shrank from')
    expect(root.textContent).toContain('Runs tests now runs as code')
    expect(root.textContent).toContain('Loops that went away')
    expect(all(root, (n) => n.attributes.href === '#problems/mistakes?sample=1').length).toBeGreaterThan(0)
    expect(all(root, (n) => n.nodeName === 'details').length).toBeGreaterThan(0)
  })

  test('each diagram gives its own loop share, the same two numbers as the headline, not the report-wide one', () => {
    const root = renderAt('#harness/process?sample=1')
    const [, before, after] = /from (\d+)% of the time to (\d+)%/.exec(root.textContent)!
    const diagrams = all(root, (n) => n.attributes['data-evidence-meaning'] === 'flow-diagram')
    expect(diagrams[0].textContent).toContain(`${before}% of the agent's step time`)
    expect(diagrams[1].textContent).toContain(`${after}% of the agent's step time`)
  })

  test('empty state when processAfter is missing', () => {
    const data = { ...HarnessSample.data(), processAfter: undefined }
    const root = renderAt('#harness/process', { harness: data } as Partial<ReportData>)
    expect(root.textContent).toContain('Coming soon.')
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'flow-diagram').length).toBe(0)
  })

  test('no data and no sample: the frame empty state', () => {
    const root = renderAt('#harness/process')
    expect(root.textContent).toContain('Coming soon.')
  })
})
