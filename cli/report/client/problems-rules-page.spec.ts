import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsRulesPage } from './problems-rules-page'
import { ReportShell } from './report-shell'
import { RetiredRoute } from '../fixtures/retired-route'

RetiredRoute.open()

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
  test('renders rules headline, built-in rules table, config footer and the Guards section', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/rules', data)
    const text = root.textContent

    expect(text).toContain('The rules held in')
    expect(text).toContain('Test before commit')
    expect(text).toContain('Read a file before editing it')
    expect(text).toContain('Stop after two failures')
    expect(text).toContain('~/.claude/pipeline/process-config.json')
    expect(text).toContain('Guards')
    expect(text).toContain('None is on until you switch it on.')
  })

  test('expands rule violations at #problems/rules/test-before-commit', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/rules/test-before-commit', data)
    const expanded = cls(root, 'tm-rule-breaches')
    expect(expanded.length).toBeGreaterThanOrEqual(1)
  })

  test('with no guard switched on it says so and shows no figures about guards', () => {
    const data = makeReportFixture({ guards: [] })
    const root = renderAt('#problems/rules', data)
    expect(root.textContent).toContain('No guard is switched on for this project.')
    expect(root.textContent).not.toMatch(/spoke up|Never wrong|Wrong in \d+|412|Fired/)
    expect(cls(root, 'tm-guard-row')).toHaveLength(0)
    expect(cls(root, 'tm-cmd-box')[0].textContent).toContain(`guards ${data.caseName}`)
  })

  test('a live guard shows its own mode, counts and proof, and never a button that changes a setting', () => {
    const data = makeReportFixture({ guards: [{ id: 'read-before-edit', title: 'Read a file first', mode: 'watch', fired: 7, failed: 4, worked: 2, proof: 'none' }] })
    const beforeConfig = JSON.stringify(data.config)
    const root = renderAt('#problems/rules', data)
    const row = cls(root, 'tm-guard-row')[0].textContent
    for (const part of ['Read a file first', 'Watching', '7 times', '4 failed, 2 worked, 1 not known', 'not tested']) expect(row).toContain(part)
    expect(all(root, (n) => n.attributes['data-guard-mode'] !== undefined)).toHaveLength(0)
    expect(JSON.stringify(data.config)).toBe(beforeConfig)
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

describe('ProblemsRulesPage plain words', () => {
  test('each built-in rule says which tasks it checks, so a prose-only commit is not a missing check', () => {
    const root = renderAt('#problems/rules')
    const text = root.textContent
    expect(text).toContain('Checks tasks that change code and then commit. Changes to notes or docs only (.md, .txt) are not checked.')
    expect(text).toContain('Checks tasks that edit a file.')
    expect(text).toContain('Checks tasks with at least one tool call.')
  })

  test('the headline says these are the built-in rules and counts one rule on one task', () => {
    const text = renderAt('#problems/rules').textContent
    expect(text).toMatch(/The rules held in \d+% of their checks\. A check is one rule on one task\./)
  })

  test('the "more" button says it shows more tasks that broke the rule', () => {
    const root = renderAt('#problems/rules')
    const more = all(root, (n) => n.nodeName === 'button' && /more/.test(n.textContent))
    for (const b of more) expect(b.textContent).toMatch(/^Show \d+ more tasks? that broke it$/)
  })

  test('without guard settings it says why, not that the report is at fault', () => {
    const data = makeReportFixture({ guards: undefined })
    const root = renderAt('#problems/rules', data)
    expect(root.textContent).not.toContain('This report does not say which guards are on.')
    expect(root.textContent).toContain('Which guards are on is not part of this report.')
    expect(root.textContent).toContain('npx tracemill@beta guards')
    // the command is brought in once, not twice
    expect(root.textContent).not.toContain('The command below lists')
    expect(root.textContent).toContain('Which guards are on is not part of this report. To list the guards that are on, with how often each stepped in, and the ones that fit your logs with how each would have done, run:')
  })
})

describe('ProblemsRulesPage bars', () => {
  test('every rule row uses the same columns, so equal shares draw equal bars', async () => {
    const { REPORT_STYLE } = await import('./report-style')
    const rule = /\.tm-rule-row \{([^}]*)\}/.exec(REPORT_STYLE)![1]!
    expect(rule).toContain('display: grid')
    expect(rule).toMatch(/grid-template-columns: minmax\(0, 1fr\) \d+px \d+px \d+px;/)
  })
})
