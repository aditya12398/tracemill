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

/** the fixture judge with the given answers and an active label; `active` defaults to Your Claude */
function withAnswers(answers: { yes: number; no: number; unsure: number } | undefined, extra: Partial<ReportData['judge']> = {}): ReportData {
  const base = makeReportFixture()
  return makeReportFixture({ judge: { ...base.judge, answers, ...extra } })
}

describe('SettingsJudgePage', () => {
  test('opens with the question and a headline; renders all 4 judge rows, active marker, and copy commands', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    const text = content.textContent

    expect(text).toContain('Is the AI check on, and is it working?')
    expect(text).toContain('On. No steps checked yet; they are checked in the background after the next report.')
    expect(text).toContain('No local model found. Set one up ›')

    for (const col of ['AI check', 'Licence', 'Where it runs', 'Cost', 'Tested on 30 samples']) {
      expect(text).toContain(col)
    }
    for (const name of ['Local open model', 'Your Claude', 'Hosted AI check', 'Your own endpoint']) {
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
    // every command pastes and runs as it stands: the installed tracemill, a real choice, no placeholder
    // the installed binary only installs and updates, so settings run through the CLI path, as on the Rules page
    // the same change two ways, each labelled with where it runs
    expect(cmds).toEqual(['/tracemill judge claude', 'npx tracemill@beta config judge claude'])
    expect(root.textContent).toContain('Inside a Claude Code session:')
    expect(root.textContent).toContain('In a terminal:')
    expect(cmds.join(' ')).not.toMatch(/<name>| \| /)
    expect(text).toContain('The report is read-only. Paste a command in Claude Code or your terminal.')
    // every choice the config accepts is named, agy included
    expect(text).toContain("The choices are off, claude, agy (Google's Antigravity command), local, hosted and endpoint; gemini and deepseek are ready-made hosted choices.")
    expect(text).toContain('Hosted and endpoint send steps off this machine, so they are set only in the terminal, with --confirm-send-data.')
    expect(text).toContain('What did it flag?')
    expect(text).toContain('Evidence ›')
    const next = all(content, (n) => n.nodeName === 'a' && n.attributes.class === 'tm-next-a')
    expect(next.map((a) => a.attributes.href)).toEqual(['#problems/evidence'])
  })

  test('user text says AI check, never judge, outside commands', () => {
    const text = (render().textContent ?? '').replace(/\/tracemill judge \S+|npx tracemill@beta (config )?judge[.\w]* ?\S*/g, '').replace('Flow Judge', '') // a product name
    expect(text).not.toMatch(/\b[Jj]udges?\b/)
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
    expect(tip.textContent).toContain('You mark 30 steps once, from your own sessions. They are kept with the project name and task, and used to test every AI check. Mark yours: npx tracemill@beta judge mark')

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

  test('answers yes 160, no 12, unsure 14: headline says On, and working, with 186 dots', () => {
    const root = render(withAnswers({ yes: 160, no: 12, unsure: 14 }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('On, and working. Your Claude (Haiku) has checked 186 steps.')
    const dots = all(content, (n) => n.nodeName === 'circle')
    expect(dots.length).toBe(186)
  })

  test('unsure 40 of 100 gives a headline with unsure on 40%', () => {
    const root = render(withAnswers({ yes: 50, no: 10, unsure: 40 }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('On, but unsure on 40% of steps.')
    expect(content.textContent).not.toContain('On, and working')
  })

  test('off gives The AI check is off. and the command box still renders', () => {
    const base = makeReportFixture()
    const root = render(makeReportFixture({
      judge: { ...base.judge, active: 'claude', activeLabel: 'Off', answers: undefined },
    }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('The AI check is off.')
    // said once, as the headline, not again under it
    expect(content.textContent.split('The AI check is off.').length - 1).toBe(1)
    expect(content.textContent).toContain('Turn it on to have up to 8 recent steps of each task checked by your own Claude.')
    const cmds = cls(content, 'tm-cmd-code').map((c) => c.textContent)
    expect(cmds).toContain('/tracemill judge claude')
  })

  test('900 answers give a label with one dot per 3 steps and 300 dots', () => {
    const root = render(withAnswers({ yes: 600, no: 200, unsure: 100 }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('one dot per 3 steps')
    const dots = all(content, (n) => n.nodeName === 'circle')
    expect(dots.length).toBe(300)
  })

  test('the active row with testedRight 29 of 30 shows 29 of 30 and passes', () => {
    const root = render()
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('29 of 30')
    expect(content.textContent).toContain('passes; we want 29 or more')
  })

  test('active row missing from rows: no agreement block', () => {
    const base = makeReportFixture()
    const root = render(makeReportFixture({
      judge: { ...base.judge, active: 'nope', activeLabel: 'Ghost judge' },
    }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).not.toContain('Agrees with your marks')
  })

  test('no answers and total 0: no dot grid and no answers block', () => {
    const root = render(withAnswers({ yes: 0, no: 0, unsure: 0 }))
    const content = cls(root, 'tm-content')[0]
    expect(all(content, (n) => n.nodeName === 'circle').length).toBe(0)
    expect(content.textContent).toContain('No steps checked yet')
  })
})

describe('SettingsJudgePage trust states', () => {
  const withTrust = (extra: Record<string, unknown>, answers = { yes: 20, no: 2, unsure: 1 }): ReportData => {
    const base = makeReportFixture()
    return makeReportFixture({ judge: { ...base.judge, answers, ...extra } as ReportData['judge'] })
  }
  const headline = (root: FakeNode): string => cls(root, 'tm-answer-h')[0].textContent

  test('consent not-asked: headline Not asked yet. then what is sent, where and rough cost, no dots', () => {
    const root = render(withTrust({ consent: 'not-asked' }))
    const content = cls(root, 'tm-content')[0]
    expect(headline(root)).toBe('Not asked yet.')
    expect(content.textContent).toContain('What would be sent')
    expect(content.textContent).toContain('Rough cost')
    expect(all(content, (n) => n.nodeName === 'circle').length).toBe(0)
  })

  test('tested untested: the headline itself says Not tested against your marks yet. and never working', () => {
    const base = makeReportFixture()
    const rows = base.judge.rows.map((r) => (r.id === base.judge.active ? { ...r, testedRight: null, testedOf: null } : r))
    const root = render(withTrust({ tested: 'untested', rows }))
    expect(headline(root)).toContain('Not tested against your marks yet.')
    expect(headline(root).toLowerCase()).not.toContain('working')
    expect(cls(root, 'tm-judge-tag')[0].textContent.toLowerCase()).not.toContain('working')
  })

  test('tested unknown (no field, no active test result): same, and nothing is inferred', () => {
    const base = makeReportFixture()
    const rows = base.judge.rows.map((r) => ({ ...r, testedRight: null, testedOf: null }))
    const root = render(withTrust({ rows }))
    expect(headline(root)).toContain('Not tested against your marks yet.')
    expect(headline(root).toLowerCase()).not.toContain('working')
  })

  test('tested passed: the headline says working', () => {
    const root = render(withTrust({ tested: 'passed' }))
    expect(headline(root)).toContain('On, and working.')
    expect(headline(root)).not.toContain('Not tested')
  })

  test('tested failed: not working, says it did not pass', () => {
    const root = render(withTrust({ tested: 'failed' }))
    expect(headline(root)).toContain('did not pass your marks')
    expect(headline(root).toLowerCase()).not.toContain('working')
  })

  test('answers from different rubric versions: only the newest are counted, with a muted note', () => {
    const answerRows = [
      { answer: 'yes', rubricVersion: '1' }, { answer: 'no', rubricVersion: '1' }, { answer: 'no', rubricVersion: '1' },
      { answer: 'yes', rubricVersion: '2' }, { answer: 'yes', rubricVersion: '2' },
    ]
    const root = render(withTrust({ tested: 'passed', answerRows }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).toContain('Answers from older rules are not counted.')
    expect(all(content, (n) => n.nodeName === 'circle').length).toBe(2)
  })

  test('no version data: no note and answers unchanged', () => {
    const root = render(withTrust({ tested: 'passed' }))
    const content = cls(root, 'tm-content')[0]
    expect(content.textContent).not.toContain('older rules')
    expect(all(content, (n) => n.nodeName === 'circle').length).toBe(23)
  })
})
