import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsRulesPage } from './problems-rules-page'
import { ReportShell } from './report-shell'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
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
  saved = [g.document, g.location, g.localStorage, g.window]
  store = new Map()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  }
  g.location = { hash: '#problems/rules' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('problems', 'rules', (host, ctx) => ProblemsRulesPage.render(host, ctx, ctx.route.id))
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('ProblemsRulesPage', () => {
  test('renders rules headline, built-in rules table, config footer, and experimental Guards section', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/rules', data)
    const text = root.textContent

    expect(text).toContain('Your rules held in')
    expect(text).toContain('Test before commit')
    expect(text).toContain('Read a file before editing it')
    expect(text).toContain('Stop after two failures')
    expect(text).toContain('~/.claude/pipeline/process-config.json')
    expect(text).toContain('Guards')
    expect(text).toContain('Experimental')
    expect(text).toContain('Test edited right after it failed')
    expect(text).toContain('Tracemill never turns one on for you.')
  })

  test('expands rule violations at #problems/rules/test-before-commit', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/rules/test-before-commit', data)
    const expanded = cls(root, 'tm-rule-breaches')
    expect(expanded.length).toBeGreaterThanOrEqual(1)
  })

  test('clicking guard mode button shows CopyCommandBox and never mutates config', () => {
    const data = makeReportFixture()
    const beforeConfig = JSON.stringify(data.config)
    const root = renderAt('#problems/rules', data)

    const blockBtns = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Block' && n.attributes['data-guard-mode'] === 'block')
    expect(blockBtns.length).toBeGreaterThanOrEqual(1)
    blockBtns[0].dispatch('click')

    const cmdBoxes = cls(root, 'tm-cmd-box')
    expect(cmdBoxes.length).toBeGreaterThanOrEqual(1)
    expect(cmdBoxes[0].textContent).toContain('config rules.')
    expect(cmdBoxes[0].textContent).toContain('block')
    expect(JSON.stringify(data.config)).toBe(beforeConfig)
    expect(blockBtns[0].attributes['aria-pressed']).toBe('false')
  })

  test('escapes hostile HTML in custom rule name', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const data = makeReportFixture({
      config: {
        ...base.config,
        rules: {
          off: [],
          custom: [{ name: hostile, before: 'Commit', needs: 'Run tests' }],
        },
      },
    })
    const root = renderAt('#problems/rules', data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('passes OldTabScan with zero hits', () => {
    const root = renderAt('#problems/rules')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })
})
