import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsCausesPage } from './problems-causes-page'
import { ReportShell } from './report-shell'
import { CAUSES_V093_WORDS } from './words/causes-v093-words'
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
  g.location = { hash: '#problems/causes' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('problems', 'causes', (host, ctx) => ProblemsCausesPage.render(host, ctx))
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

const MIN = 60_000
const base = makeReportFixture()
const template = base.failureModes[0]
const mode = (id: string, name: string, lostMs: number, extra: Partial<typeof template> = {}) => ({
  ...template,
  id,
  name,
  lostMs,
  lowConfidence: false,
  ...extra,
})
// three failure patterns (18, 14, 9 minutes) listed out of order, plus a cost mode
const threeAndCost = () => makeReportFixture({
  failureModes: [
    mode('hook_block', 'Gamma loop', 9 * MIN),
    mode('cost', 'Token spend', 0, { tokens: 406_000, count: 4, sessions: 2 }),
    mode('syntax_edit', 'Alpha syntax', 18 * MIN),
    mode('permission_denial', 'Beta denial', 14 * MIN),
  ],
})

describe('ProblemsCausesPage', () => {
  test('less than a minute lost is said so, not as 0 minutes', () => {
    const text = renderAt('#problems/causes', makeReportFixture({ failureModes: [mode('hook_block', 'Gamma loop', 8000), mode('syntax_edit', 'Alpha syntax', 4000)] })).textContent
    // the requirement changed: a small loss is said in exact seconds (one rounding rule), never as 0 minutes
    expect(text).toContain('cost all 12s lost')
    expect(text).not.toContain('0 minutes')
  })

  test('lists failure patterns by time lost, with cost under "Spend, not failure"', () => {
    const root = renderAt('#problems/causes', threeAndCost())
    const items = cls(root, 'tm-cause-item')
    expect(items.length).toBe(3)
    expect(items[0].textContent).toContain('Alpha syntax')
    expect(items[1].textContent).toContain('Beta denial')
    expect(items[2].textContent).toContain('Gamma loop')
    const text = root.textContent
    expect(text).toContain('Spend, not failure')
    expect(text.indexOf('Token spend')).toBeGreaterThan(text.indexOf('Spend, not failure'))
    expect(text.indexOf('Token spend')).toBeGreaterThan(text.indexOf('Gamma loop'))
    expect(text).toContain('406k tokens')
    expect(all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#compare/cost').length).toBeGreaterThanOrEqual(1)
  })

  test('headline counts the patterns that cover 80% of lost time and the total minutes', () => {
    const root = renderAt('#problems/causes', threeAndCost())
    const headline = cls(root, 'tm-answer-h')[0].textContent
    expect(headline).toContain('3 patterns')
    expect(headline).toContain('41 minutes')
  })

  test('hook fix renders a copy box with config_text and a "Copy the hook" button', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const hook = data.failureModes[0].fixOptions.find((o) => o.kind === 'hook')!
    const box = cls(root, 'tm-cmd-box').find((b) => b.textContent.includes(hook.config_text))
    expect(box).toBeDefined()
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Copy the hook').length).toBeGreaterThanOrEqual(1)
  })

  test('renders the empty state when no patterns exist', () => {
    const data = makeReportFixture({ failureModes: [] })
    const root = renderAt('#problems/causes', data)
    expect(cls(root, 'tm-empty-state').length).toBe(1)
    expect(root.textContent).toContain('No patterns found yet.')
  })

  // The rule is about the page's own wording and markup. Data such as a CLAUDE.md file name is shown as given.
  test('no page wording, heading or class contains an all-caps word of 4 or more letters', () => {
    const root = renderAt('#problems/causes', threeAndCost())
    const strings = (v: unknown): string[] =>
      typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []
    const headings = all(root, (n) => /^h[1-6]$/.test(n.nodeName)).map((n) => n.textContent)
    const classes = all(root, () => true).map((n) => n.attributes.class ?? '')
    const caps = [...strings(CAUSES_V093_WORDS), ...headings, ...classes]
      .flatMap((t) => t.match(/\b[A-Z]{4,}\b/g) ?? [])
      .filter((w) => !['UTF', 'JSON', 'HTML'].includes(w))
    expect(caps).toEqual([])
  })

  test('renders the selected pattern with its three anchored numbers and what happened', () => {
    const root = renderAt('#problems/causes', threeAndCost())
    const detail = cls(root, 'tm-causes-anchors')[0].textContent
    expect(detail).toContain('lost of')
    expect(detail).toContain('logged time, waiting for you included') // the base is named: logged time, as on Cost
    expect(detail).toContain('times in')
    expect(root.textContent).toContain('What happened')
    expect(root.textContent).toContain('Why it happens')
    expect(root.textContent).toContain('The fix')
    expect(root.textContent).toContain('Where does it happen?')
    expect(root.textContent).toContain('What exactly was flagged?')
  })

  test('renders low confidence label on unverified failure mode', () => {
    const data = makeReportFixture()
    const lowMode = data.failureModes.find((m) => m.lowConfidence)!
    const root = renderAt(`#problems/causes/${encodeURIComponent(lowMode.id)}`, data)
    expect(root.textContent).toContain('early, few examples')
    expect(cls(root, 'tm-hover-trigger').length).toBeGreaterThanOrEqual(1)
  })

  test('clicking another failure mode updates right detail pane', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const buttons = cls(root, 'tm-cause-item')
    expect(buttons.length).toBe(data.failureModes.length)
    buttons[1].dispatch('click')
    expect(cls(root, 'tm-cause-title')[0].textContent).toContain(data.failureModes[1].name)
  })

  test('renders unclassified failure mode cleanly with raw event links', () => {
    const base = makeReportFixture()
    const ev = base.events[0]
    const data = makeReportFixture({
      failureModes: [
        {
          id: '',
          name: '',
          summary: 'No matching rule',
          count: 1,
          sessions: 1,
          rateLabel: '1 event',
          lostMs: 12_000,
          tokens: 0,
          why: ['Step failed.', 'Unknown trigger.', 'No taxonomy rule matched.', 'Needs review.', 'Inspect the raw event.'],
          whySource: 'rule template',
          whyTokens: 0,
          lowConfidence: true,
          sampleEvents: [{ id: ev.id, time: '09:10:00', tool: 'Bash', target: 'echo hi', outcome: 'fail' }],
          fixOptions: [],
        },
      ],
    })
    const root = renderAt('#problems/causes', data)
    expect(root.textContent).toContain('Unclassified')
    expect(all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').includes(`#work/event/${encodeURIComponent(ev.id)}`)).length).toBeGreaterThanOrEqual(1)
  })

  test('accept/reject controls reveal CopyCommandBox without executing network calls', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const rejectBtn = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Reject')[0]
    expect(rejectBtn).toBeDefined()
    rejectBtn.dispatch('click')
    expect(root.textContent).toContain('fix reject')
  })

  test('escapes hostile HTML in mode name, why text, and fix text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const data = makeReportFixture({
      failureModes: [
        {
          ...base.failureModes[0],
          name: hostile,
          summary: hostile,
          why: [hostile, hostile, hostile, hostile, hostile],
        },
      ],
    })
    const root = renderAt('#problems/causes', data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('passes OldTabScan with zero hits', () => {
    const root = renderAt('#problems/causes')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })
})

describe('ProblemsCausesPage fix terminal', () => {
  test('the fix text sits inside .tm-term and the copy button still works', async () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const term = cls(root, 'tm-term')[0]
    expect(term).toBeDefined()
    const hook = data.failureModes[0].fixOptions.find((o) => o.kind === 'hook')!
    expect(term.textContent).toContain(hook.title)
    expect(term.textContent).toContain(hook.summary)
    const btn = all(term, (n) => n.nodeName === 'button' && n.textContent === 'Copy the hook')[0]
    expect(btn).toBeDefined()
    const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: () => Promise.resolve() } } })
    btn.dispatch('click')
    for (let i = 0; i < 5; i++) await Promise.resolve()
    Object.defineProperty(globalThis, 'navigator', own)
    expect(btn.textContent).toBe('Copied')
  })

  test('an evidence step with no recorded result is muted, not painted as a failure', () => {
    const base = makeReportFixture()
    const mode = { ...base.failureModes[0], sampleEvents: [
      { id: 'a', time: '09:10:00', tool: 'Bash', target: 'x', outcome: 'unknown' },
      { id: 'b', time: '09:11:00', tool: 'Bash', target: 'y', outcome: 'fail' },
      { id: 'c', time: '09:12:00', tool: 'Bash', target: 'z', outcome: 'ok' },
    ] }
    const root = renderAt('#problems/causes', makeReportFixture({ failureModes: [mode] }))
    const rows = all(root, (n) => n.attributes.class === 'tm-causes-ev')
    const last = (i: number): FakeNode => rows[i].children[rows[i].children.length - 1]
    expect(rows).toHaveLength(3)
    expect(last(0).attributes.class).toBe('tm-muted')
    expect(last(1).attributes.class).toBe('tm-bad')
    expect(last(2).attributes.class).toBe('tm-good')
    // a step with no pass or fail (a stage move) says nothing rather than a vague "no result"
    expect(rows.map((r) => last(rows.indexOf(r)).textContent)).toEqual(['', 'failed', 'passed'])
  })
})

describe('ProblemsCausesPage words a person can act on', () => {
  const SEC = 1000
  const small = () => makeReportFixture({
    failureModes: [
      mode('rework', 'Redone work (rework)', 70 * SEC),
      mode('loop', 'Going in circles (loops)', 33 * SEC),
      mode('wrong_file', 'Wrong file or lost context', 12 * SEC),
      mode('tool_error', 'Tool error', 5 * SEC),
    ],
  })

  test('a loss under ten minutes reads in minutes and seconds, never rounded up to "1 min"', () => {
    const root = renderAt('#problems/causes', small())
    const labels = cls(root, 'tm-cause-min').map((n) => n.textContent)
    expect(labels).toEqual(['1m 10s', '33s', '12s', '5s'])
  })

  test('the headline says how many of the listed patterns cover most of the loss, with exact times', () => {
    const root = renderAt('#problems/causes', small())
    const headline = cls(root, 'tm-answer-h')[0].textContent
    expect(headline).toContain('2 of 4 patterns')
    expect(headline).toContain('1m 43s')
    expect(headline).toContain('2m 0s')
    expect(headline).not.toContain('make up')
  })

  test('the fix is titled once, has no stray "help" word, and does not repeat the why text', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const textNodes = all(root, (n) => n.nodeName === '#text').map((n) => n.textContent.trim())
    expect(textNodes.filter((t) => t === 'The fix')).toHaveLength(1)
    const term = cls(root, 'tm-term')[0]
    expect(term.textContent).not.toMatch(/\bhelp\b/)
    expect(term.textContent).not.toContain(data.failureModes[0].why[0])
  })

  test('the report changes nothing itself: its buttons give real commands and say so', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    expect(root.textContent).toContain(CAUSES_V093_WORDS.actionsNote)
    expect(root.textContent).not.toContain('Re-run this analysis')
    const rerun = all(root, (n) => n.nodeName === 'button' && n.textContent === CAUSES_V093_WORDS.rerunLabel)[0]
    rerun.dispatch('click')
    // the one command form the report writes: npx tracemill@beta runs the installed program
    expect(root.textContent).toContain(`npx tracemill@beta report ${data.caseName}`)
    expect(root.textContent).not.toContain('tracemill why')
  })
})

describe('ProblemsCausesPage: its totals are the ones other pages link to, and add up', () => {
  test('the page states the problem-step total that Overview links to', () => {
    const data = makeReportFixture()
    const total = data.failureModes.reduce((sum, m) => sum + m.count, 0)
    expect(renderAt('#problems/causes', data).textContent).toContain(`${total} steps with a problem in all.`)
  })

  test('a step two patterns flag counts once in the total, and the page says the rows can add up to more', () => {
    const data = makeReportFixture()
    const [m1, m2, ...rest] = data.failureModes
    data.failureModes = [{ ...m1!, count: 3, stepIds: ['s:1', 's:2', 's:3'] }, { ...m2!, count: 2, stepIds: ['s:3', 's:4'] }, ...rest.map((m, i) => ({ ...m, stepIds: Array.from({ length: m.count }, (_, k) => `x${i}:${k}`) }))]
    data.facts = undefined
    const distinct = new Set(data.failureModes.flatMap((m) => m.stepIds!)).size
    const text = renderAt('#problems/causes', data).textContent
    expect(text).toContain(`${distinct} steps with a problem in all.`)
    expect(text).toContain('A step can count under more than one pattern; the total counts it once.')
  })

  test('the headline total is the sum of the rounded row times', () => {
    const data = makeReportFixture()
    const text = renderAt('#problems/causes', data).textContent
    const m = /of the (?:(\d+)m )?(\d+)s lost/.exec(text) ?? /all (?:(\d+)m )?(\d+)s lost/.exec(text)
    if (m === null) return
    const shown = Number(m[1] ?? 0) * 60 + Number(m[2])
    const rows = data.failureModes.filter((f) => f.id !== 'cost' && (f.lostMs ?? 0) > 0).reduce((s, f) => s + Math.round((f.lostMs ?? 0) / 1000), 0)
    expect(shown).toBe(rows)
  })
})

describe('ProblemsCausesPage: a guard you can use now comes with its command', () => {
  test('the warning guard names the runnable command and offers it to copy', () => {
    const data = makeReportFixture()
    const loop = data.failureModes.find((m) => m.id === 'loop') ?? data.failureModes[0]!
    const guard = { id: 'loop-guard', kind: 'guard', title: 'Warn at the second failed run', summary: 'Stop a step after two failed runs and ask. This version cannot stop it yet; a guard that warns at the second failed run is available now: tracemill guards.', planned: false, rank: 1, copy_text: '', config_text: '', cost: 'Low', evidence: 'Seen in 3 steps over 2 sessions' }
    const modes = [{ ...loop, id: 'loop', fixOptions: [guard] }]
    const text = renderAt('#problems/causes/loop', makeReportFixture({ failureModes: modes as never })).textContent
    expect(text).toContain('available now: npx tracemill@beta guards.')
    expect(text).toContain(`npx tracemill@beta guards ${data.caseName}`)
    expect(text).not.toContain('the guards command')
  })
})

describe('ProblemsCausesPage: the headline names its patterns; the update link is not inside "Why it happens"', () => {
  test('the headline names each pattern it counts, most first', () => {
    const SEC = 1000
    const base = makeReportFixture().failureModes[0]!
    const m = (id: string, name: string, lostMs: number) => ({ ...base, id, name, lostMs })
    const data = makeReportFixture({ failureModes: [m('rework', 'Redone work (rework)', 70 * SEC), m('loop', 'Going in circles (loops)', 33 * SEC), m('wrong_file', 'Wrong file or lost context', 12 * SEC), m('tool_error', 'Tool error', 5 * SEC)] as never })
    const headline = cls(renderAt('#problems/causes', data), 'tm-answer-h')[0].textContent
    expect(headline).toContain('Redone work (rework) and Going in circles (loops), most first')
  })

  test('"Update this report" sits after the fixes, not between the why and the fix', () => {
    const data = makeReportFixture()
    const root = renderAt(`#problems/causes/${encodeURIComponent(data.failureModes[0]!.id)}`, data)
    const text = root.textContent
    const fixAt = text.indexOf('The fix')
    const updateAt = text.indexOf('Update this report with your latest sessions')
    expect(fixAt).toBeGreaterThan(-1)
    expect(updateAt).toBeGreaterThan(fixAt)
  })
})
