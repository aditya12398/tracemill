import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { SettingsPrivacyPage } from './settings-privacy-page'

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
  g.location = { hash: '#settings/privacy' }
  g.window = { onkeydown: null, onhashchange: null }
  g.fetch = () => { throw new Error('network forbidden on read-only settings page') }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window, g.fetch] = saved
})

function render(data: ReportData = makeReportFixture()): FakeNode {
  g.location = { hash: '#settings/privacy' }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('settings', 'privacy', SettingsPrivacyPage.render)
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('SettingsPrivacyPage', () => {
  test('says what is sent, to where, when, and how to turn it off', () => {
    const text = cls(render(), 'tm-content')[0].textContent
    expect(text).toContain('Up to 8 recent steps per task')
    expect(text).toContain('Anthropic')
    expect(text).toContain('claude -p')
    expect(text).toContain('session start and end')
    expect(text).toContain('Google')
    expect(text).toContain('the vendor')
    expect(text).toContain('where you point it')
    expect(text).not.toContain('flagged')
  })

  test('renders the privacy sections, 5 sent-anywhere rows with turn-off commands, and 3 data actions', () => {
    const data = makeReportFixture({ caseName: 'demo-shop', contentOn: false })
    const root = render(data)
    const content = cls(root, 'tm-content')[0]
    const text = content.textContent

    expect(text).toContain('‹ Settings')
    expect(text).toContain('Privacy and data')
    expect(text).toContain('Your logs stay on your machine.')
    expect(text).not.toContain('Nothing is sent anywhere unless you turn on a judge that needs it')
    expect(text).toContain('Content capture: off')

    for (const heading of ['What is recorded', 'What is not recorded', 'Where it lives', 'Sent anywhere?', 'Your data']) {
      expect(text).toContain(heading)
    }
    expect(text).toContain('Tool name and the first word of a command')
    expect(text).toContain('Secrets in common shapes are replaced with [redacted]. It does not catch every secret, so read a report before you share it.')
    expect(text).toContain('~/.claude/pipeline/events/<project>/')

    for (const row of [
      'Recording and viewing',
      'Setup question (once, if you say yes)',
      'AI check, Your Claude',
      'AI check, local model or own endpoint',
      'AI check, hosted judge',
    ]) {
      expect(text).toContain(row)
    }

    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    expect(cmds).toEqual([
      'tracemill config judge.budgetTokens 0',
      'tracemill config viewer.autoBuild false',
      'tracemill config judge.budgetTokens 0',
      'tracemill config judge.budgetTokens 0',
      'tracemill forget demo-shop',
      'tracemill export demo-shop --format csv',
      'tracemill export demo-shop --with-text',
    ])
  })

  test('reflects contentOn: true accurately', () => {
    const root = render(makeReportFixture({ contentOn: true }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('Content capture: on')
  })

  test('has zero writable controls and passes OldTabScan', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => ['input', 'textarea', 'select'].includes(n.nodeName.toLowerCase())).length).toBe(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders hostile caseName strictly as text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const root = render(makeReportFixture({ caseName: hostile }))
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(content, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(cls(content, 'tm-cmd-code').map((c) => c.textContent)).toContain(`tracemill forget ${hostile}`)
  })
})
