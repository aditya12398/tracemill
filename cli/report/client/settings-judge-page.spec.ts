import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { SettingsJudgePage } from './settings-judge-page'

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
  g.location = { hash: '#settings/judge' }
  g.window = { onkeydown: null, onhashchange: null }
  g.fetch = () => { throw new Error('network forbidden on read-only settings page') }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window, g.fetch] = saved
})

function render(data: ReportData = makeReportFixture()): FakeNode {
  g.location = { hash: '#settings/judge' }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('settings', 'judge', SettingsJudgePage.render)
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('SettingsJudgePage', () => {
  test('renders full board 22 copy, all 4 judge rows, active marker, and copy commands', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    const text = content.textContent

    expect(text).toContain('‹ Settings, then AI check judge')
    expect(text).toContain('AI check: which judge is used')
    expect(text).toContain('This page shows the judge in use. To change it, run a command or edit the config file. The report picks the change up the next time it is built.')
    expect(text).toContain('Using now: Your Claude (Haiku).')
    expect(text).toContain('No local model found. Set one up ›')

    for (const col of ['Judge', 'Licence', 'Where it runs', 'Cost', 'Tested on 30 samples']) {
      expect(text).toContain(col)
    }
    for (const name of ['Local open model', 'Your Claude', 'Hosted decision judge', 'Your own endpoint']) {
      expect(text).toContain(name)
    }
    expect(text).toContain('28 right of 30')
    expect(text).toContain('rough (we want 29)')
    expect(text).toContain('29 right of 30')
    expect(text).toContain('passes (we want 29)')
    expect(text).toContain('Not tested yet')

    const rows = all(content, (n) => n.nodeName === 'tr' && n.attributes['data-judge-id'] !== undefined)
    expect(rows.length).toBe(4)
    expect(rows.filter((r) => (r.attributes.class ?? '').includes('selected')).map((r) => r.attributes['data-judge-id'])).toEqual(['claude'])

    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    expect(cmds).toContain('/tracemill judge local | claude | hosted | endpoint')
    expect(cmds).toContain('bun /tmp/cli/main.ts config judge <name>')
    expect(text).toContain('--confirm-send-data')
    expect(text).toContain('Why this matters')
    expect(text).toContain('Send traces to open eval tools ›')
    expect(text).toContain('Planned: DeepEval, MLflow and AgentEvals, through the OpenTelemetry trace format.')
  })

  test('tested result cell wraps HoverNote with exact board 22 popover text (hover + focus)', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    const wraps = cls(content, 'tm-hover-wrap')
    expect(wraps.length).toBe(4)

    const testedWrap = wraps[1]
    const trigger = testedWrap.children[0]
    const tip = testedWrap.children[1]
    expect(trigger.textContent).toBe('29 right of 30')
    expect(tip.attributes.role).toBe('tooltip')
    expect(tip.attributes.hidden).toBe('')
    expect(tip.textContent).toContain('Tested on 30 steps you marked')
    expect(tip.textContent).toContain('You mark 30 steps once, from your own sessions. They are kept with the project name and task, and used to test every judge. Mark yours: tracemill judge mark')

    trigger.dispatch('mouseenter')
    expect(tip.attributes.hidden).toBeUndefined()
    trigger.dispatch('mouseleave')
    expect(tip.attributes.hidden).toBe('')

    trigger.dispatch('focus')
    expect(tip.attributes.hidden).toBeUndefined()
    trigger.dispatch('blur')
    expect(tip.attributes.hidden).toBe('')
  })

  test('offers detected local model without auto-switching active judge (J-02)', () => {
    const base = makeReportFixture()
    const data = makeReportFixture({
      judge: { ...base.judge, active: 'claude', activeLabel: 'Your Claude (Haiku)', localFound: 'Selene Mini 8B' },
    })
    const root = render(data)
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('Using now: Your Claude (Haiku).')
    expect(content.textContent).toContain('Selene Mini 8B')
    expect(content.textContent).toContain('/tracemill judge local')
    expect(data.judge.active).toBe('claude')
    const selected = all(content, (n) => n.nodeName === 'tr' && (n.attributes.class ?? '').includes('selected'))
    expect(selected.map((r) => r.attributes['data-judge-id'])).toEqual(['claude'])
  })

  test('is strictly read-only with zero writable controls and passes OldTabScan', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => ['input', 'textarea', 'select'].includes(n.nodeName.toLowerCase())).length).toBe(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders hostile cliPath and localFound strictly as text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const root = render(makeReportFixture({
      cliPath: hostile,
      judge: { ...base.judge, localFound: hostile },
    }))
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(content.textContent).toContain(hostile)
  })
})
