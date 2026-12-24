import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { OldTabScan } from '../../../evidence/old-tab-scan'
import { makeReportFixture } from '../../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { ReportData } from '../../report-data'
import { DefaultPages } from '../default-pages'
import { ReportShell } from '../report-shell'
import { SidePanel } from '../ui/side-panel'
import { ListMemory } from '../ui/templates/list-memory'
import { ListStoryPage } from '../ui/templates/list-story-page'
import type { ListStorySpec } from '../ui/templates/template-types'
import { HARNESS_GROWTH_WORDS } from '../words/harness-growth-words'
import { HARNESS_PROCESS_WORDS } from '../words/harness-process-words'
import { MISTAKE_WORDS } from '../words/mistake-words'
import { TROUBLESHOOT_WORDS } from '../words/troubleshoot-words'
import { RankedFixCatalogue } from '../../../fixes/ranked-fix-catalogue'
import type { FixOption } from '../../../fixes/fix-option'
import type { FailureModeSummary } from '../../report-data'
import { HarnessSample } from '../harness/harness-sample'
import type { HarnessData } from '../harness/harness-data'
import { CopyButton } from './copy-button'
import { MistakeDetail } from './mistake-detail'
import { MistakeStory, type Mistake, type Stage } from './mistake-story'
import { PrimaryFix } from './primary-fix'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
const spies: Array<{ mockRestore(): void }> = []

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
/** every class in `c`, which may name several */
const hasClass = (n: FakeNode, c: string): boolean => c.split(' ').every((one) => String(n.attributes.class ?? '').split(/\s+/).includes(one))
const byClass = (r: FakeNode, c: string): FakeNode[] => all(r, (n) => hasClass(n, c))
const text = (r: FakeNode, c: string): string[] => byClass(r, c).map((n) => n.textContent)

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
  return root
}

const stages = (tested: Stage['state']): Stage[] => [
  { name: 'seen', state: 'done', note: 'Seen 4 times in 2 tasks.' },
  { name: 'why', state: 'done', note: 'It failed again.' },
  { name: 'fix', state: 'done', note: 'Offered: a line' },
  { name: 'tested', state: tested, note: tested === 'not-yet' ? 'Not tested yet.' : 'Fewer findings since the rule.' },
  { name: 'kept', state: 'not-yet', note: 'Not kept yet.' },
]
const mistake = (id: string, extra: Partial<Mistake> = {}): Mistake => ({
  id, title: `title ${id}`, lostMs: 60_000, tokens: null, tasksHit: 3, sessions: 2, stages: stages('not-yet'),
  fixCommand: `npx tracemill@beta fix accept ${id}`, fixKind: 'record', source: 'recorded', ...extra,
})
const stub = (list: Mistake[]): void => { spies.push(spyOn(MistakeStory, 'build').mockReturnValue(list)) }

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
  ListMemory.clear()
})
afterEach(() => {
  while (spies.length) spies.pop()!.mockRestore()
  SidePanel.attach(null)
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('Troubleshoot · Mistakes', () => {
  test('the tab list has Troubleshoot and no Harness tab', () => {
    const root = renderAt('#problems/mistakes')
    const tabs = text(root, 'tm-tab')
    expect(tabs).toContain('Troubleshoot')
    expect(tabs).not.toContain('Harness')
    expect(tabs).not.toContain('Diagnostics')
    expect(text(root, 'tm-tab active')).toEqual(['Troubleshoot'])
    expect(text(root, 'tm-section-link')).toEqual(['Mistakes', 'Growth', 'How it works now', 'Evidence', 'Files'])
    expect(text(root, 'active').filter((t) => t === 'Mistakes')).toEqual(['Mistakes'])
  })

  test('the tab opens on Mistakes by default', () => {
    const root = renderAt('#problems')
    expect(byClass(root, 'tm-mistake').length).toBe(1)
  })

  test('rail lists one item per MistakeStory entry', () => {
    const report = makeReportFixture()
    const expected = MistakeStory.build(report, null)
    const root = renderAt('#problems/mistakes')
    const items = byClass(root, 'tm-t2-item')
    expect(items.length).toBe(expected.length)
    expect(items.map((i) => byClass(i, 'tm-t2-item-title')[0].textContent)).toEqual(expected.map((m) => m.title))
    expect(items[1].attributes.href).toBe(`#problems/mistakes/${encodeURIComponent(expected[1].id)}`)
  })

  test('detail has the dot timeline, the fix panel and the numbers column with time lost and tokens', () => {
    const root = renderAt('#problems/mistakes')
    const detail = byClass(root, 'tm-t2-detail')[0]
    const story = byClass(detail, 'tm-fixstory')[0]
    expect(byClass(story, 'tm-fixstory-row').map((r) => byClass(r, 'tm-fixstory-name')[0].textContent)).toEqual(['seen', 'why', 'fix', 'tested', 'kept'])
    expect(byClass(detail, 'tm-term').length).toBe(1)
    const nums = byClass(detail, 'tm-mistake-nums')[0]
    const labels = text(nums, 'tm-num-label')
    expect(labels.some((l) => l.startsWith('lost'))).toBe(true)
    expect(labels).toContain('tokens lost')
    for (const stat of byClass(nums, 'tm-stat')) expect(byClass(stat, 'tm-hint')[0].textContent.length).toBeGreaterThan(0)
  })

  test('a fix cost that is already a sentence keeps one full stop', () => {
    const cost = (words: string): string => {
      const base = makeReportFixture().failureModes[0]
      const root = renderAt('#problems/mistakes', { failureModes: [{ ...base, fixOptions: base.fixOptions!.map((f) => ({ ...f, cost: words })) }] })
      return byClass(root, 'tm-term')[0].textContent
    }
    for (const words of ['About 23 tokens in every session.', 'About 23 tokens in every session']) {
      expect(cost(words)).toContain('Costs: About 23 tokens in every session.')
      expect(cost(words)).not.toContain('session..')
    }
  })

  test('real report shows recorded stages only', () => {
    const root = renderAt('#problems/mistakes', { applied: [] })
    expect(root.textContent).not.toContain('Sample data')
    expect(root.textContent).not.toContain('Sample project')
    const rows = byClass(byClass(root, 'tm-fixstory')[0], 'tm-fixstory-row')
    expect(rows[3].textContent).toContain('not yet')
    expect(hasClass(rows[3], 'pending')).toBe(true)
    expect(hasClass(rows[4], 'pending')).toBe(true)
  })

  test('?state=untested keeps only items whose tested stage is not-yet', () => {
    stub([mistake('a'), mistake('b', { stages: stages('done') }), mistake('c'), mistake('d', { stages: stages('not-measured') })])
    const root = renderAt('#problems/mistakes?state=untested')
    expect(text(root, 'tm-t2-item-title')).toEqual(['title a', 'title c'])
    expect(text(root, 'tm-t2-filter')).toEqual(['All 4', 'Not tested yet 2', 'Tested 2'])
    expect(text(root, 'tm-t2-filter active')).toEqual(['Not tested yet 2'])
    expect(byClass(root, 'tm-t2-item')[1].attributes.href).toBe('#problems/mistakes/c?state=untested')
    const tested = renderAt('#problems/mistakes?state=tested')
    expect(text(tested, 'tm-t2-item-title')).toEqual(['title b', 'title d'])
  })

  test('the page renders through ListStoryPage with scope project', () => {
    const seen: ListStorySpec[] = []
    const real = ListStoryPage.render.bind(ListStoryPage)
    spies.push(spyOn(ListStoryPage, 'render').mockImplementation((host, spec) => { seen.push(spec); real(host, spec) }))
    renderAt('#problems/mistakes')
    expect(seen.length).toBe(1)
    expect(seen[0].scope).toBe('project')
  })

  test('a null tasks hit or sessions reads not measured, and a record fix says it records your choice', () => {
    stub([mistake('a', { tasksHit: null, sessions: null, lostMs: null })])
    const root = renderAt('#problems/mistakes')
    const nums = byClass(root, 'tm-mistake-nums')[0]
    const stat = (label: string): FakeNode => byClass(nums, 'tm-stat').find((s) => byClass(s, 'tm-num-label')[0].textContent.startsWith(label))!
    expect(byClass(stat('tasks hit'), 'tm-num')[0].textContent).toBe('not measured')
    expect(byClass(stat('sessions'), 'tm-num')[0].textContent).toBe('not measured')
    expect(byClass(stat('lost'), 'tm-num')[0].textContent).toBe('not measured')
    expect(nums.textContent).toContain('Records your choice')
    expect(text(root, 'tm-t2-item-meta')).toEqual(['time not measured'])
  })

  test('a command fix says it makes the change, with the command to copy', () => {
    stub([mistake('a', { fixKind: 'command', fixCommand: 'npx tracemill@beta hooks add x' })])
    const root = renderAt('#problems/mistakes')
    const nums = byClass(root, 'tm-mistake-nums')[0]
    expect(nums.textContent).toContain('Adds the fix for you')
    expect(byClass(nums, 'tm-mistake-copy')[0].attributes['data-command']).toBe('npx tracemill@beta hooks add x')
  })

  test('time lost sits in the numbers column with its share of all lost time', () => {
    stub([mistake('a', { lostMs: 90_000 }), mistake('b', { lostMs: 30_000 })])
    const root = renderAt('#problems/mistakes')
    const nums = byClass(root, 'tm-mistake-nums')[0]
    expect(byClass(nums, 'tm-num')[0].textContent).toBe('1m 30s')
    expect(text(nums, 'tm-num-label')[0]).toBe('lost, of 2m 0s in all')
    expect(byClass(nums, 'tm-mistake-bar-fill')[0].attributes.style).toContain('75%')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toBe('title a cost 1m 30s of the 2m 0s lost.')
  })

  test('the method is in the side panel', () => {
    const root = renderAt('#problems/mistakes')
    const trigger = all(root, (n) => n.attributes['data-more'] === 'method')
    expect(trigger.length).toBe(1)
    expect(trigger[0].textContent).toBe('How mistakes are found ›')
  })

  test('an old fix address opens the mistake that fix was built for', () => {
    const picked = (id: string): string => byClass(renderAt(`#harness/fixes/${id}?sample=1`), 'tm-t2-item selected')[0].textContent
    expect(picked('safe-edit')).toContain('Edit left a file that does not parse')
    // a second fix for the same part of the harness, not the one its story is told from
    expect(picked('bug-to-test')).toContain('Ran the whole test suite for one change')
  })

  test('the panel gives the total of problem steps that Overview links here with', () => {
    const total = makeReportFixture().failureModes.reduce((sum, m) => sum + m.count, 0)
    expect(renderAt('#problems/causes?more=method').textContent).toContain(`${total} steps with a problem in all.`)
  })

  test('sample data is labelled when asked for, with the sample fix and its undo command', () => {
    const root = renderAt('#problems/mistakes?sample=1')
    expect(root.textContent).toContain('Sample data')
    expect(byClass(root, 'tm-t2-item').length).toBeGreaterThan(0)
    expect(byClass(root, 'tm-term-title')[0].textContent).toContain('.tracemill/fixes/')
    expect(byClass(root, 'tm-mistake-copy')[0].textContent).toBe('Copy the undo command')
  })

  test('growth, process and stage render under the merged tab', () => {
    const growth = renderAt('#problems/growth')
    expect(text(growth, 'tm-tab active')).toEqual(['Troubleshoot'])
    expect(text(growth, 'tm-section-link active')).toEqual(['Growth'])
    // no rounds in a real report: the summary says so, with the way to the sample
    expect(byClass(growth, 'tm-page-host')[0].textContent).toContain('Coming soon')
    const grown = renderAt('#problems/growth?sample=1')
    expect(byClass(grown, 'tm-page-host')[0].textContent).toContain(HARNESS_GROWTH_WORDS.question)
    expect(byClass(grown, 'tm-hgchart-svg').length).toBe(1)
    const process = renderAt('#problems/process?sample=1')
    expect(text(process, 'tm-section-link active')).toEqual(['How it works now'])
    expect(byClass(process, 'tm-page-host')[0].textContent).toContain(HARNESS_PROCESS_WORDS.question)
    const stage = renderAt('#problems/stage?sample=1')
    expect(stage.attributes.class).toBe('tm-app tm-stage-app')
    expect(byClass(stage, 'tm-stage-host')[0].children.length).toBeGreaterThan(0)
  })

  test('the growth sample link stays on the merged tab', () => {
    const root = renderAt('#problems/growth')
    const links = all(root, (n) => n.nodeName.toLowerCase() === 'a' && String(n.attributes.href ?? '').includes('sample=1'))
    expect(links.map((l) => l.attributes.href)).toEqual(['#problems/growth?sample=1'])
  })
})

const catalogue = new RankedFixCatalogue()
const optionsFor = (mode: string): FixOption[] => catalogue.options(mode, { evidence_step_ids: ['e1'], sessions: 2, proposals: [] })
/** one of the fixture's causes, renamed and given the catalogue's real fix options for `mode` */
function causeFor(mode: string, extra: Partial<FailureModeSummary> = {}): FailureModeSummary {
  const base = makeReportFixture().failureModes[0]
  return { ...base, id: mode, name: `name of ${mode}`, fixOptions: optionsFor(mode), ...extra }
}
const panelText = (root: FakeNode): string => byClass(root, 'tm-panel-host')[0].textContent

describe('Troubleshoot · fix round 1', () => {
  test('C1: a built fix leads before a planned one, so the CLAUDE.md line shows: [guard planned, claude_md]', () => {
    const [guard, line] = optionsFor('rework')
    expect(guard.kind).toBe('guard')
    expect(guard.planned).toBe(true)
    expect(PrimaryFix.of([guard, line])?.kind).toBe('claude_md')
  })

  for (const mode of ['rework', 'wrong_file', 'permission_denial', 'loop']) {
    test(`C1: ${mode} shows its CLAUDE.md line as the fix, never the catalogue's first option`, () => {
      const options = optionsFor(mode)
      const line = options.find((o) => o.kind === 'claude_md')!
      expect(options[0].kind).not.toBe('claude_md')
      expect(PrimaryFix.of(options)).toBe(line)
      const root = renderAt('#problems/mistakes', { failureModes: [causeFor(mode)] })
      expect(byClass(root, 'tm-term-title')[0].textContent).toBe(line.target)
      expect(byClass(root, 'tm-term')[0].textContent).toContain(line.copy_text)
      const rows = byClass(byClass(root, 'tm-fixstory')[0], 'tm-fixstory-row')
      expect(rows[2].textContent).toContain(`Offered: ${line.title}`)
      expect(text(root, 'tm-mistake-level on')).toEqual(['Prompt line'])
      expect(byClass(root, 'tm-answer-h')[0].textContent).toContain('One added line is the first fix.')
      expect(byClass(root, 'tm-mistake-copy')[0].attributes['data-command']).toContain(`fix accept ${line.id}`)
    })
  }

  test('I1: the sample view shows sample figures only, none of the real report', () => {
    const real = makeReportFixture({ loggedTasks: 110 } as Partial<ReportData>)
    const root = renderAt('#problems/mistakes?sample=1', { loggedTasks: 110 } as Partial<ReportData>)
    const page = byClass(root, 'tm-page-host')[0].textContent
    expect(page).not.toContain('110')
    for (const c of real.failureModes) expect(page).not.toContain(c.name)
    for (const c of real.failureModes) expect(page).not.toContain(`${c.count} times`)
    expect(page).not.toContain('Records your choice')
  })

  test('I2: the kept view asks whether the fix earned its place and shows what it changed', () => {
    const root = renderAt('#problems/mistakes?sample=1')
    expect(byClass(root, 'tm-answer-q')[0].textContent).toBe('Did this fix earn its place?')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toMatch(/^Safe edit tool: unseen tasks finished went from \d+% to \d+%\.$/)
    const nums = byClass(root, 'tm-mistake-nums')[0]
    expect(byClass(nums, 'tm-mistake-h')[0].textContent).toBe('What it changed')
    expect(byClass(nums, 'tm-num')[0].textContent).toMatch(/^\d+% → \d+%$/)
    expect(text(nums, 'tm-num-label')[0]).toBe('unseen tasks finished')
    expect(nums.textContent).toContain('Predicted: +10 to +18 points on unseen tasks')
    expect(nums.textContent).toMatch(/\d+ runs/)
  })

  test('I2: with no before and after figures, what it changed reads not measured', () => {
    const sample = HarnessSample.data()
    const harness: HarnessData = { ...sample, rounds: [], fixes: sample.fixes.map((f) => ({ ...f, observed: { seen: null, unseen: null } })) }
    const root = renderAt('#problems/mistakes', { harness } as Partial<ReportData>)
    const nums = byClass(root, 'tm-mistake-nums')[0]
    expect(byClass(nums, 'tm-mistake-h')[0].textContent).toBe('What it changed')
    const values = byClass(nums, 'tm-num').map((n) => n.textContent)
    expect(values.slice(0, 3)).toEqual(['not measured', 'not measured', 'not measured'])
    expect(nums.textContent).not.toContain('%')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toContain('not measured on unseen tasks yet')
  })

  test('I3: the story shows the why in one sentence; the side panel holds it in full', () => {
    const cause = causeFor('loop', { why: ['First sentence here. Second sentence follows.', 'A third line.'] })
    const root = renderAt('#problems/mistakes?more=mistake', { failureModes: [cause] })
    const why = byClass(byClass(root, 'tm-fixstory')[0], 'tm-fixstory-row')[1]
    expect(byClass(why, 'tm-fixstory-note')[0].textContent).toBe('First sentence here.')
    expect(panelText(root)).toContain('First sentence here. Second sentence follows.')
    expect(panelText(root)).toContain('A third line.')
    expect(MistakeDetail.firstSentence('No stop at all')).toBe('No stop at all')
  })

  test('I4: the item panel keeps every Causes feature: other fixes, the line, the hook, the guards command, the overlap note', () => {
    const hook: FixOption = { ...optionsFor('syntax_edit').find((o) => o.kind === 'hook')! }
    const line = optionsFor('loop').find((o) => o.kind === 'claude_md')!
    const guards: FixOption = { ...optionsFor('loop').find((o) => o.kind === 'guard')!, summary: 'Run tracemill guards to switch it on.' }
    const planned = optionsFor('rework').find((o) => o.kind === 'guard')!
    const a = causeFor('loop', { fixOptions: [guards, line, hook, planned], count: 3, stepIds: ['x1', 'x2', 'x3'] })
    const b = causeFor('rework', { count: 2, stepIds: ['x1', 'x4'], lostMs: 1000 })
    const root = renderAt('#problems/mistakes?more=mistake', { failureModes: [a, b] })
    const panel = byClass(root, 'tm-panel-host')[0]
    const boxes = byClass(panel, 'tm-cmd-box').map((n) => n.textContent)
    expect(boxes.some((t) => t.includes(line.copy_text) && t.includes('Copy the line'))).toBe(true)
    expect(boxes.some((t) => t.includes(hook.config_text) && t.includes('Copy the hook'))).toBe(true)
    expect(boxes.some((t) => t.includes('npx tracemill@beta guards demo-shop'))).toBe(true)
    expect(panel.textContent).toContain('Other fixes')
    expect(panel.textContent).toContain(`${planned.title} · not in this version yet`)
    expect(panel.textContent).toContain('A step can count under more than one pattern; the total counts it once.')
    expect(all(root, (n) => n.attributes['data-more'] === 'mistake')[0].textContent).toBe('More on this mistake ›')
  })
})

describe('Troubleshoot · what the old Causes, Gaps and Fixes pages checked', () => {
  const HOSTILE = '<script>alert(1)</script><img src=x onerror=alert(1)>'
  const markup = (root: FakeNode): number => all(root, (n) => ['script', 'img'].includes(n.nodeName.toLowerCase())).length
  const gapOnly = (gap: Partial<HarnessData['gaps'][number]>): Partial<ReportData> => {
    const sample = HarnessSample.data()
    return { failureModes: [], harness: { ...sample, source: 'recorded', fixes: [], rounds: [], baseline: null, gaps: [{ ...sample.gaps[3]!, ...gap }] } } as Partial<ReportData>
  }

  test('hostile text in a mistake\'s name, why and fix stays text, on the page and in its panel', () => {
    const base = makeReportFixture().failureModes[0]!
    const cause = {
      ...base, name: HOSTILE, summary: HOSTILE, why: Array<string>(5).fill(HOSTILE),
      sampleEvents: base.sampleEvents.map((e) => ({ ...e, target: HOSTILE })),
      fixOptions: base.fixOptions.map((o) => ({ ...o, title: HOSTILE, summary: HOSTILE, copy_text: HOSTILE, config_text: HOSTILE, target: HOSTILE, cost: HOSTILE })),
    }
    const root = renderAt('#problems/mistakes?more=mistake', { failureModes: [cause] })
    expect(markup(root)).toBe(0)
    expect(byClass(root, 'tm-mistake-title')[0]!.textContent).toBe(HOSTILE)
    expect(byClass(root, 'tm-term')[0]!.textContent).toContain(HOSTILE)
    expect(panelText(root)).toContain(HOSTILE)
  })

  test('hostile text in a gap and in a built fix stays text', () => {
    const gap = renderAt('#problems/mistakes?more=mistake', gapOnly({ failure: HOSTILE, advice: HOSTILE }))
    expect(markup(gap)).toBe(0)
    expect(byClass(gap, 'tm-mistake-title')[0]!.textContent).toBe(HOSTILE)
    const sample = HarnessSample.data()
    const harness: HarnessData = { ...sample, fixes: sample.fixes.map((f) => ({ ...f, title: HOSTILE, code: HOSTILE, undoCommand: HOSTILE })) }
    const built = renderAt('#problems/mistakes?more=mistake', { harness } as Partial<ReportData>)
    expect(markup(built)).toBe(0)
    expect(byClass(built, 'tm-term')[0]!.textContent).toContain(HOSTILE)
  })

  test('names no old tab, and shouts no word: real data, sample data and the panels', () => {
    const serialize = (n: FakeNode): string => n.nodeName === '#text' ? n.textContent
      : `<${n.nodeName}${Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')}>${n.children.map(serialize).join('')}</${n.nodeName}>`
    const strings = (v: unknown): string[] => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []
    const caps = (t: string): string[] => (t.match(/\b[A-Z]{4,}\b/g) ?? []).filter((w) => !['CLAUDE', 'JSON', 'HTML'].includes(w))
    expect([...strings(TROUBLESHOOT_WORDS), ...strings(MISTAKE_WORDS)].flatMap(caps)).toEqual([])
    for (const hash of ['#problems/mistakes', '#problems/mistakes?more=mistake', '#problems/mistakes?more=method', '#problems/mistakes?sample=1']) {
      const root = renderAt(hash)
      expect(OldTabScan.find(serialize(root))).toEqual([])
      expect(all(root, (n) => /^h[1-6]$/.test(n.nodeName)).flatMap((n) => caps(n.textContent))).toEqual([])
    }
  })

  test('a step two patterns flag counts once in the total', () => {
    const [a, b] = makeReportFixture().failureModes
    const failureModes = [{ ...a!, count: 3, stepIds: ['s1', 's2', 's3'] }, { ...b!, count: 2, stepIds: ['s3:err', 's4'] }]
    expect(renderAt('#problems/mistakes?more=method', { failureModes }).textContent).toContain('4 steps with a problem in all.')
  })

  test('an example step with no recorded result is not painted as a failure', () => {
    const base = makeReportFixture().failureModes[0]!
    const sampleEvents = ['unknown', 'fail', 'ok'].map((outcome, i) => ({ id: `e${i}`, time: `09:1${i}`, tool: 'Bash', target: 'x', outcome }))
    const out = byClass(renderAt('#problems/mistakes', { failureModes: [{ ...base, sampleEvents }] }), 'tm-mistake-ev-out')
    expect(out.map((n) => [n.textContent, hasClass(n, 'bad')])).toEqual([['', false], ['failed', true], ['passed', false]])
  })

  test('a loss under ten minutes reads in minutes and seconds', () => {
    const [a, b] = makeReportFixture().failureModes
    const root = renderAt('#problems/mistakes', { failureModes: [{ ...a!, lostMs: 70_000 }, { ...b!, lostMs: 33_000 }] })
    expect(text(root, 'tm-t2-item-meta').map((t) => t.split(' lost')[0])).toEqual(['1m 10s', '33s'])
    expect(text(byClass(root, 'tm-mistake-nums')[0]!, 'tm-num')[0]).toBe('1m 10s')
  })

  test('the total adds the time as logged and rounds once, as Overview does, not row by row', () => {
    const [a, b] = makeReportFixture().failureModes
    const root = renderAt('#problems/mistakes', { failureModes: [{ ...a!, lostMs: 64_600 }, { ...b!, lostMs: 60_500 }] })
    // 125.1 s; the rows rounded first would add up to 126
    expect(byClass(root, 'tm-answer-h')[0]!.textContent).toContain('of the 2m 5s lost')
  })

  test('a gap seen only in the logs says how often it was seen, never that tasks were lost', () => {
    const root = renderAt('#problems/mistakes', gapOnly({ occurrences: 19, tasksHit: 11, tokensSpent: 940 }))
    expect(byClass(root, 'tm-fixstory-row')[0]!.textContent).toContain('Seen 19 times in 11 tasks.')
    const page = byClass(root, 'tm-page-host')[0]!.textContent
    expect(page).not.toMatch(/lost \d+ tasks?|\d+ tasks? lost|tokens lost/)
    // its tokens say what they count, and the unit is said once
    expect(page).toContain('940tokens spent until it worked again')
    expect(page).not.toContain('tokens tokens')
  })

  test('a removed fix says when and why, and offers no undo', () => {
    const sample = HarnessSample.data()
    const harness: HarnessData = { ...sample, gaps: [sample.gaps[2]!], fixes: sample.fixes.filter((f) => f.id === 'read-first') }
    const root = renderAt('#problems/mistakes/read-first', { harness } as Partial<ReportData>)
    const kept = byClass(byClass(root, 'tm-fixstory')[0]!, 'tm-fixstory-row')[4]!
    expect(kept.textContent).toContain('was removed in round 6: missed its predicted range twice')
    expect(root.textContent).not.toContain('Copy the undo command')
    expect(all(root, (n) => (n.attributes['data-command'] ?? '').includes('harness remove')).length).toBe(0)
  })

  test('a database that could not be read is said, never "no mistakes"', () => {
    const health = { dbUnreadable: 'file is not a database' } as unknown as ReportData['health']
    const unread = renderAt('#problems/mistakes', { failureModes: [], health })
    expect(byClass(unread, 'tm-answer-h')[0]!.textContent).toContain('Not read.')
    const none = byClass(renderAt('#problems/mistakes', { failureModes: [] }), 'tm-answer-h')[0]!.textContent
    expect(none).toBe(TROUBLESHOOT_WORDS.headlineEmpty)
  })
})

describe('CopyButton', () => {
  const nav = globalThis as { navigator?: unknown }
  let savedNav: PropertyDescriptor | undefined
  const setClipboard = (clipboard: unknown): void => {
    savedNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard }, configurable: true, writable: true })
  }
  afterEach(() => {
    if (savedNav) Object.defineProperty(globalThis, 'navigator', savedNav)
    else delete nav.navigator
    savedNav = undefined
    delete (FakeNode.prototype as unknown as { select?: unknown }).select
  })
  const flush = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve() }

  test('says Copied only once the copy worked', async () => {
    const written: string[] = []
    setClipboard({ writeText: (t: string) => { written.push(t); return Promise.resolve() } })
    const wrap = CopyButton.render('npx tracemill@beta fix accept a', 'Copy the command') as unknown as FakeNode
    const button = byClass(wrap, 'tm-mistake-copy')[0]
    button.dispatch('click')
    expect(button.textContent).toBe('Copy the command')
    await flush()
    expect(written).toEqual(['npx tracemill@beta fix accept a'])
    expect(button.textContent).toBe('Copied')
    expect(byClass(wrap, 'tm-mistake-copy-field').length).toBe(0)
  })

  test('on a failed copy shows the command, selected, with Copy it from here', async () => {
    const selected: string[] = []
    ;(FakeNode.prototype as unknown as { select: () => void }).select = function (this: FakeNode) { selected.push(this.value) }
    setClipboard({ writeText: () => Promise.reject(new Error('denied')) })
    const wrap = CopyButton.render('npx tracemill@beta fix accept a', 'Copy the command') as unknown as FakeNode
    const button = byClass(wrap, 'tm-mistake-copy')[0]
    button.dispatch('click')
    await flush()
    expect(button.textContent).toBe('Copy the command')
    expect(wrap.textContent).toContain('Copy it from here')
    const field = byClass(wrap, 'tm-mistake-copy-field')[0]
    expect(field.value).toBe('npx tracemill@beta fix accept a')
    expect(selected).toEqual(['npx tracemill@beta fix accept a'])
  })

  test('with no clipboard at all it shows the command to copy by hand', () => {
    setClipboard(undefined)
    const wrap = CopyButton.render('npx tracemill@beta fix accept a', 'Copy the command') as unknown as FakeNode
    byClass(wrap, 'tm-mistake-copy')[0].dispatch('click')
    expect(wrap.textContent).toContain('Copy it from here')
    expect(byClass(wrap, 'tm-mistake-copy')[0].textContent).toBe('Copy the command')
  })
})
