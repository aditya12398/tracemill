import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { SettingsAccessPage } from './settings-access-page'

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
  g.location = { hash: '#settings/access' }
  g.window = { onkeydown: null, onhashchange: null }
  g.fetch = () => { throw new Error('network forbidden on read-only settings page') }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window, g.fetch] = saved
})

function render(data: ReportData = makeReportFixture()): FakeNode {
  g.location = { hash: '#settings/access' }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('settings', 'access', SettingsAccessPage.render)
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('SettingsAccessPage', () => {
  test('renders exact board 29 copy, DB stats, 4 live query commands, and the not-yet-built MCP box', () => {
    const data = makeReportFixture()
    const root = render(data)
    const content = cls(root, 'tm-content')[0]
    const text = content.textContent

    expect(text).toContain('‹ Settings')
    expect(text).toContain('Agent access and trajectories')
    expect(text).toContain('Let your coding agent read the facts in this report, and see where your trajectories are kept. Everything here is read-only. It cannot change your settings.')
    expect(text).toContain('Where your trajectories are kept')
    expect(text).toContain('~/.claude/pipeline/ (local, your user only)')
    expect(text).toContain('38 MB')
    expect(text).toContain('11 tasks · 4 sessions')
    expect(text).toContain('Yes, with a backup taken first')
    expect(text).toContain('Step through a trajectory ›')
    expect(text).toContain('Not built yet. Will search by failure mode or file, bundle a failure, export to the open trace format.')

    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    expect(cmds).toEqual([
      // real flags of the query command, with the project; MCP is not in this version, so no command is offered for it
      'npx tracemill@beta query score --project demo-shop',
      'npx tracemill@beta query failures --project demo-shop --limit 3',
      'npx tracemill@beta query hotspots --project demo-shop --limit 3',
      'npx tracemill@beta query steps --project demo-shop --file src/cart/checkout.py',
    ])
    expect(text).toContain('Not in this version yet.')
    expect(text).toContain('72, grade B, Build features.')
    expect(text).toContain('Weakest area: Focus 54')
    expect(text).toContain('src/cart/checkout.py · src/ui/CartSummary.tsx')
    expect(text).toContain('Connect your agent (MCP)')
    expect(text).toContain('Not in this version yet. Until then your agent can run the queries above in a terminal: they read score, failures, hotspots and steps, and never change config.')
    expect(text).toContain('Prompts and thinking are included only if you turned on content capture. A failed query never stops your session.')
  })

  test('handles dbStats === null gracefully with migrate command (Q-05)', () => {
    const root = render(makeReportFixture({ dbStats: null }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('not built yet')
    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    expect(cmds).toContain('npx tracemill@beta migrate')
  })

  test('has zero writable controls and passes OldTabScan', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => ['input', 'textarea', 'select'].includes(n.nodeName.toLowerCase())).length).toBe(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders hostile topFile and cliPath strictly as text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const hostileFile = { ...base.hotspots.all.files[0], path: hostile }
    const root = render(makeReportFixture({
      cliPath: hostile,
      dbStats: null,
      hotspots: {
        all: { ...base.hotspots.all, files: [hostileFile] },
        d30: { ...base.hotspots.d30, files: [hostileFile] },
      },
    }))
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    expect(cmds).toContain('npx tracemill@beta migrate')
    expect(cmds.some((c) => c?.endsWith(`--file ${hostile}`))).toBe(true)
  })
})
