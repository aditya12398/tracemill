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
  test('what a judge is sent names whole tasks, and every company it can go to', () => {
    const text = render().textContent
    for (const said of ['Each finished task is also sent once as a whole', 'the first 80 characters of your request', 'whether the last test passed', 'whether a commit was made', 'Google through your own agy', 'TypeSafe']) expect(text).toContain(said)
  })

  test('the export row promises only what its command writes', () => {
    const text = render().textContent
    expect(text).not.toContain('Export everything (CSV, XES, Markdown)')
    expect(text).toContain('Export your steps as CSV (set --format to xes or md for those)')
    expect(text).toContain('npx tracemill@beta export demo-shop --format csv')
  })

  test('says only what is true: two things can leave, what is recorded word for word, and the company rule', () => {
    const text = cls(render(), 'tm-content')[0].textContent
    // the setup question sends instruction files, so the judge is not the only thing that leaves
    expect(text).not.toContain('The only thing that leaves it')
    expect(text).toContain('instruction files')
    // a command is recorded with its first two words (git commit), as the recorder does
    expect(text).toContain('first two words of a command')
    expect(text).not.toContain('first word of a command')
    // replies, questions and the reasons a call was stopped are recorded, cut to 200 characters
    expect(text).toContain("the agent's replies")
    expect(text).toContain('questions it asked you')
    expect(text).toContain('Why a hook or a permission stopped a call')
    // error text is not kept, only its kind; thinking text only when switched on
    expect(text).toContain('Command output and error text')
    expect(text).toContain('"thinking": true under "signals" in ~/.claude/pipeline/process-config.json')
    // part A: steps go only to the company whose agent recorded them
    expect(text).toContain('only to the company whose agent recorded them')
    expect(text).toContain('npx tracemill@beta config judge.allow claude --confirm-send-data')
    // agy is named for what it is
    expect(text).toContain("Google's agy")
  })

  test('says what is sent, to where, when, and how to turn it off', () => {
    const text = cls(render(), 'tm-content')[0].textContent
    expect(text).toContain('Up to 8 recent steps per task')
    expect(text).toContain('Anthropic')
    expect(text).toContain('claude -p')
    expect(text).toContain('session start and end')
    expect(text).toContain('Google')
    expect(text).toContain('the vendor')
    expect(text).toContain('go to the address you set')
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
    expect(text).toContain('Content capture is off')
    expect(text).toContain("Your prompts and the agent's replies are always recorded, cut to 200 characters")

    for (const heading of ['What is recorded', 'What is not recorded', 'Where it lives', 'Sent anywhere?', 'Your data']) {
      expect(text).toContain(heading)
    }
    expect(text).toContain('Tool name and the first two words of a command')
    expect(text).toContain('Secrets in common shapes are replaced with [redacted]. It does not catch every secret, so read a report before you share it.')
    expect(text).toContain('~/.claude/pipeline/events/<project>/')

    for (const row of [
      'Recording and viewing',
      'Setup question (once, if you say yes)',
      'Judge, Your Claude',
      'Judge, local model or own endpoint',
      'Judge, hosted',
    ]) {
      expect(text).toContain(row)
    }

    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    // each AI check row turns off with the one plain command; rows that send nothing say so in words
    expect(cmds).toEqual([
      'npx tracemill@beta config judge off',
      'npx tracemill@beta config judge off',
      'npx tracemill@beta config judge off',
      'npx tracemill@beta forget demo-shop',
      'npx tracemill@beta export demo-shop --format csv',
      'npx tracemill@beta export demo-shop --with-text',
    ])
  })

  test('content capture is called a setting that adds two things, and the setup question is explained', () => {
    const text = cls(render(makeReportFixture({ contentOn: true })), 'tm-content')[0].textContent ?? ''
    expect(text).toContain('Content capture is a setting that keeps two more things')
    expect(text).toContain('Content capture is on now.')
    expect(text).toContain('the one setup question (asked once: may Claude Haiku read your CLAUDE.md and similar instruction files to learn the stages of your work?)')
  })

  test('reflects contentOn: true accurately', () => {
    const root = render(makeReportFixture({ contentOn: true }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('Content capture is on')
    // how to turn it off, and what "prompt text in queries" means, said plainly
    expect(content.textContent).toContain('"content": false under "signals" in ~/.claude/pipeline/process-config.json')
    expect(content.textContent).toContain('when you or an agent asks Tracemill about past steps')
    expect(content.textContent).not.toContain('agent queries')
  })

  test('says first that prompts are always stored, then exactly what the switch changes, on and off', () => {
    for (const contentOn of [true, false]) {
      const text = cls(render(makeReportFixture({ contentOn })), 'tm-content')[0].textContent ?? ''
      const first = text.indexOf('Your prompts and the agent\'s replies are always recorded, cut to 200 characters. Content capture does not change that.')
      expect(first).toBeGreaterThan(-1)
      expect(first).toBeLessThan(text.indexOf('Content capture is o'))
      expect(text).toContain('why a hook or a permission prompt stopped a call')
      expect(text).toContain('prompt text in answers when you or an agent asks Tracemill about past steps')
    }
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
    expect(cls(content, 'tm-cmd-code').map((c) => c.textContent)).toContain(`npx tracemill@beta forget ${hostile}`)
  })

  test('every row that can send has something in its turn-off cell, and the page says whether the judge is on now', () => {
    const root = render(makeReportFixture())
    const rows = all(root, (n) => n.nodeName === 'tr' && n.parent?.nodeName === 'tbody' && cls(n, 'tm-privacy-off').length === 1)
    for (const row of rows) expect(cls(row, 'tm-privacy-off')[0]!.textContent.trim()).not.toBe('')
    expect(root.textContent).toMatch(/The judge is (on|off) now/)
  })
})
