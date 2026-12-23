import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { SettingsThresholdsPage } from './settings-thresholds-page'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown; fetch?: unknown }
let saved: [unknown, unknown, unknown, unknown, unknown]
let store: Map<string, string>

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] =>
  all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window, g.fetch]
  store = new Map()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  }
  g.location = { hash: '#settings/thresholds' }
  g.window = { onkeydown: null, onhashchange: null }
  g.fetch = () => { throw new Error('network forbidden on read-only settings page') }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window, g.fetch] = saved
})

function render(data: ReportData = makeReportFixture()): FakeNode {
  g.location = { hash: '#settings/thresholds' }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('settings', 'thresholds', SettingsThresholdsPage.render)
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('SettingsThresholdsPage', () => {
  test('renders exact board 23 copy and all 8 DEFAULT_CONFIG.thresholds rows', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    const text = content.textContent

    expect(text).toContain('‹ Settings')
    expect(text).toContain('Thresholds')
    expect(text).toContain('When something counts as a finding. Defaults suit most projects. Change one and the next report is built with it.')
    expect(text).toContain('How a change is saved')
    expect(text).toContain('The report cannot save settings, so each field here shows the command to set it.')

    const expectedLabels = [
      ['Idle gap', '10 min'],
      ['Away gap', '1 hour'],
      ['Repeat count', '3'],
      ['Repeat failures', '2'],
      ['High cost: tokens', '50,000'],
      ['High cost: time', '15 min'],
      ['Too few tasks', '5'],
      ['Stall', '25 calls'],
    ] as const
    const rows = all(content, (n) => n.nodeName === 'tr' && n.attributes['data-threshold-key'] !== undefined)
    expect(rows.length).toBe(8)
    for (const [label, def] of expectedLabels) {
      expect(text).toContain(label)
      expect(text).toContain(def)
    }

    const keys = rows.map((r) => r.attributes['data-threshold-key'])
    expect(keys).toEqual(Object.keys(DEFAULT_CONFIG.thresholds))
  })

  test('clicking Reset updates CopyCommandBox without mutating config.thresholds (C-05)', () => {
    const base = makeReportFixture()
    const customConfig = {
      ...base.config,
      thresholds: { ...base.config.thresholds, loopCount: 7, idleMs: 900000 },
    }
    const data = makeReportFixture({ config: customConfig })
    const root = render(data)
    const content = cls(root, 'tm-content')[0]

    const loopVal = all(content, (n) => n.attributes['data-threshold-value'] === 'loopCount')[0]
    expect(loopVal.textContent).toBe('7')

    const resetBtn = all(content, (n) => n.attributes['data-reset'] === 'loopCount')[0]
    resetBtn.dispatch('click')

    const cmdCode = cls(content, 'tm-cmd-code')[0]
    expect(cmdCode.textContent).toBe(`npx tracemill@beta config thresholds.loopCount ${DEFAULT_CONFIG.thresholds.loopCount}`)
    expect(data.config.thresholds.loopCount).toBe(7)
    expect(all(content, (n) => n.attributes['data-threshold-value'] === 'loopCount')[0].textContent).toBe('7')

    const idleReset = all(content, (n) => n.attributes['data-reset'] === 'idleMs')[0]
    idleReset.dispatch('click')
    expect(cls(content, 'tm-cmd-code')[0].textContent).toBe(`npx tracemill@beta config thresholds.idleMs ${DEFAULT_CONFIG.thresholds.idleMs}`)
    expect(data.config.thresholds.idleMs).toBe(900000)
  })

  test('has zero writable controls and passes OldTabScan', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => ['input', 'textarea', 'select'].includes(n.nodeName.toLowerCase())).length).toBe(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  // commands no longer carry the program path, so a hostile path cannot reach them at all
  test('a hostile cliPath never reaches the page', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const root = render(makeReportFixture({ cliPath: hostile }))
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(cls(content, 'tm-cmd-code')[0].textContent).toBe('npx tracemill@beta config thresholds.loopCount 4')
  })
})
