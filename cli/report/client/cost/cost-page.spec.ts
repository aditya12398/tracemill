import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { TaskProfiler } from '../../../../hooks/process/analysis/task-profiler'
import type { ProcessEvent } from '../../../../hooks/process/event'
import { OldTabScan } from '../../../evidence/old-tab-scan'
import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { Format } from '../../../viewer/client/format'
import { STYLE } from '../../../viewer/client/style'
import { REPORT_STYLE } from '../report-style'
import { DefaultPages } from '../default-pages'
import { ReportRouter } from '../report-router'
import { ReportShell } from '../report-shell'
import { RouteRedirects } from '../route-redirects'
import { CostFixture, type CostTaskSpec } from './cost-fixture'
import { CostFlows } from './cost-flows'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const hasClass = (n: FakeNode, cls: string): boolean => (n.attributes.class ?? '').split(/\s+/).includes(cls)
const byClass = (root: FakeNode, cls: string): FakeNode[] => all(root, (n) => hasClass(n, cls))
const node = (root: FakeNode, key: string): FakeNode => all(root, (n) => n.attributes['data-node'] === key)[0]!
const nums = (root: FakeNode): string[] => byClass(root, 'tm-stat').map((s) => byClass(s, 'tm-num')[0]!.textContent)
const share = (root: FakeNode, key: string): string => byClass(node(root, key), 'tm-sk-share')[0]!.textContent

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
  return root
}

const withEvents = (events: ProcessEvent[], hash = '#work/cost'): FakeNode => renderAt(hash, { events })

/** six tasks; "write down why we use cents" holds most of the unfinished tokens */
const TASKS: CostTaskSpec[] = [
  { id: 'a', name: 'add the cart page', stages: { Build: 4000, Test: 1000 }, finished: true, failing: false },
  { id: 'b', name: 'fix the totals', stages: { Build: 1000, Fix: 1500 }, finished: true, failing: true },
  { id: 'c', name: 'write down why we use cents', stages: { Test: 900 }, finished: false, failing: true },
  { id: 'd', name: 'rename a field', stages: { Test: 100 }, finished: false, failing: false },
  { id: 'e', name: 'add a coupon', stages: { Build: 1200 }, finished: true, failing: false },
  { id: 'f', name: 'tidy styles', stages: { Fix: 300 }, finished: true, failing: false },
]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  const store = new Map<string, string>()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

/** g finished but logged no output tokens */
const WITH_SILENT: CostTaskSpec[] = [...TASKS, { id: 'g', name: 'bump the version', stages: {}, finished: true, failing: false }]

const meta = (root: FakeNode, key: string): string => byClass(node(root, key), 'tm-sk-meta')[0]!.textContent
const title = (root: FakeNode, key: string): string => node(root, key).attributes.title!
const taskCount = (root: FakeNode, key: string): number => Number(/^([\d,]+) tasks? /.exec(meta(root, key))?.[1] ?? 0)

/** the declarations of every rule whose selector is that class alone, so it hits any element carrying the class */
const bareRules = (css: string, cls: string): string[] => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, selectors]) => selectors!.split(',').some((s) => s.trim() === `.${cls}`))
  .map(([, , body]) => body!)

describe('Work › Cost, review fixes', () => {
  test('the time view says why a task finished or not in the board\'s words; the token view keeps its own', () => {
    const time = withEvents(CostFixture.events(TASKS), '#work/cost?view=time')
    expect(title(time, '2:fin')).toBe('Ended in a commit or passing test, with no correction from you.')
    expect(title(time, '2:not')).toBe('Did not end in a commit or passing test, or you corrected it.')
    const tokens = withEvents(CostFixture.events(TASKS))
    expect(title(tokens, '2:fin')).toBe('The task ended in a commit, or a passing test after the last failure, with no correction from you.')
    expect(title(tokens, '2:not')).toBe('No commit or passing test after the last failure, or you corrected it. It does not mean wasted.')
  })

  test('a finished task that wrote no tokens is still counted in the node task counts', () => {
    const root = withEvents(CostFixture.events(WITH_SILENT))
    expect(taskCount(root, '2:fin')).toBe(5)
    expect(taskCount(root, '2:fin') + taskCount(root, '2:not')).toBe(7)
    expect(taskCount(root, '1:ok') + taskCount(root, '1:loop')).toBe(7)
    expect(nums(root)[0]).toBe('10 thousand')
  })

  test('picks count a task with no tokens by its ending, but not under an activity', () => {
    const root = withEvents(CostFixture.events(WITH_SILENT))
    node(root, '2:fin').dispatch('click')
    expect(nums(root)[2]).toBe('5 of 7')
    expect(taskCount(root, '1:ok')).toBe(4)
    node(root, '0:Build').dispatch('click')
    expect(nums(root)[2]).toBe('3 of 7')
  })

  test('on the report fixture the outcome columns add up to every task', () => {
    const data = makeReportFixture()
    const finished = TaskProfiler.of(data.events, data.config).filter((p) => p.finished).length
    for (const view of ['tokens', 'time']) {
      const root = renderAt(`#work/cost?view=${view}`)
      const total = CostFlows.tokens(data.events, data.config).tasks.length
      expect(taskCount(root, '2:fin')).toBe(finished)
      expect(taskCount(root, '2:fin') + taskCount(root, '2:not')).toBe(total)
      expect(taskCount(root, '1:ok') + taskCount(root, '1:loop')).toBe(total)
    }
  })

  test('no chart element takes a margin or size from a global rule for its class', () => {
    const css = `${STYLE}\n${REPORT_STYLE}`
    const root = withEvents(CostFixture.events([...TASKS, { id: 'h', name: 'plan', stages: { Explore: 900, Ship: 900 }, finished: true, failing: false }]))
    const bars = byClass(root, 'tm-sk-bar')
    expect(bars.length).toBeGreaterThan(5)
    for (const bar of bars) {
      for (const cls of bar.attributes.class!.split(/\s+/)) {
        for (const body of bareRules(css, cls)) expect(`${cls} {${body}}`).not.toMatch(/(^|[;{\s])(margin|padding|top|height)\s*:/)
      }
    }
  })

  test('picking a node keeps the keyboard focus on it, and Show all leaves it on the first node', () => {
    const focused: string[] = []
    const proto = FakeNode.prototype as unknown as { focus?: () => void }
    proto.focus = function (this: FakeNode) { focused.push(this.attributes['data-node'] ?? this.nodeName) }
    try {
      const root = withEvents(CostFixture.events(TASKS))
      expect(focused).toEqual([])
      node(root, '2:not').dispatch('click')
      expect(focused).toEqual(['2:not'])
      node(root, '2:not').dispatch('click')
      expect(focused).toEqual(['2:not', '2:not'])
      node(root, '1:loop').dispatch('click')
      all(root, (n) => n.attributes['data-control'] === 'cost-show-all')[0]!.dispatch('click')
      expect(focused.at(-1)).toBe(all(root, (n) => n.attributes['data-node'] !== undefined)[0]!.attributes['data-node'])
    } finally {
      delete proto.focus
    }
  })

  test('a pick with no tasks reads "not measured" for the median, not 0', () => {
    for (const view of ['tokens', 'time']) {
      // only a finished task fixed anything it did not loop on: fixing and not finished keeps nothing
      const root = withEvents(CostFixture.events(TASKS), `#work/cost?view=${view}`)
      node(root, '2:not').dispatch('click')
      node(root, '0:Fix').dispatch('click')
      expect(nums(root)[2]).toBe('0 of 6')
      expect(nums(root)[3]).toBe('not measured')
    }
  })

  test('a task that logged no tokens is left out of the median, not counted as 0', () => {
    const silent = ['x', 'y', 'z'].map((id): CostTaskSpec => ({ id, name: `quiet ${id}`, stages: {}, finished: true, failing: false }))
    const plain = withEvents(CostFixture.events(TASKS))
    const mixed = withEvents(CostFixture.events([...TASKS, ...silent]))
    expect(nums(mixed)[3]).toBe(nums(plain)[3])
    for (const root of [plain, mixed]) node(root, '2:fin').dispatch('click')
    expect(nums(mixed)[3]).toBe(nums(plain)[3])
  })

  test('the side panel splits the tokens by agent and by model, each share naming its base', () => {
    const tokens = (output: number) => ({ input: 0, output, cache_read: 0, cache_write: 0 })
    const events = [
      CostFixture.ev({ id: 'a', ts: 1000, tokens: tokens(600), actor: { kind: 'main', model: 'model-a' } }),
      CostFixture.ev({ id: 'b', ts: 2000, tokens: tokens(300), actor: { kind: 'agent', agent_id: 'x', agent_type: 'reviewer', model: 'model-b' } }),
      CostFixture.ev({ id: 'c', ts: 3000, tokens: tokens(100), actor: { kind: 'main' } }),
      CostFixture.ev({ id: 'd', ts: 4000, actor: { kind: 'agent', agent_id: 'y', agent_type: 'silent', model: 'model-c' } }),
    ]
    for (const view of ['tokens', 'time']) {
      const panel = byClass(withEvents(events, `#work/cost?view=${view}&more=breakdown`), 'tm-side-panel')[0]!
      const rows = byClass(panel, 'tm-cost-split-row').map((r) => r.children.map((c) => c.textContent))
      expect(rows).toEqual([
        ['Main agent', '700', '70%'], ['reviewer', '300', '30%'],
        ['model-a', '600', '60%'], ['model-b', '300', '30%'], ['Not recorded', '100', '10%'],
      ])
      expect(panel.textContent).toContain('Share of all output tokens')
      expect(panel.textContent).not.toContain('Costly steps')
    }
  })

  /** what the report holds: expensive tasks, each with the ids of its costliest steps */
  const spendOf = (evidence: string[]): NonNullable<ReportData['spend']> =>
    ({ tasks: 1, tokens: 900, ms: 60_000, items: [{ sessionId: 's1', taskId: 't1', label: '900 tokens over 500, no yield', tokens: 900, ms: 60_000, evidence }] })
  const out = (output: number) => ({ input: 0, output, cache_read: 0, cache_write: 0 })

  test('the side panel lists the costliest steps of the expensive tasks, in the range shown, each opening its step', () => {
    const events = [
      CostFixture.ev({ id: 'small', ts: 1000, tokens: out(100), file_paths: ['src/small.ts'] }),
      CostFixture.ev({ id: 'big', ts: 2000, tokens: out(600), file_paths: ['src/big.ts'] }),
      CostFixture.ev({ id: 'reply', ts: 3000, event_type: 'model_turn', raw_tool: '', tokens: out(200) }),
      CostFixture.ev({ id: 'ask', ts: 3500, event_type: 'user_prompt', raw_tool: '' }),
      CostFixture.ev({ id: 'cheap-task', task_id: 't2', ts: 4000, tokens: out(5000), file_paths: ['src/other.ts'] }),
    ]
    const panel = byClass(renderAt('#work/cost?more=breakdown', { events, spend: spendOf(['small', 'ask', 'reply', 'big', 'not-in-range']) }), 'tm-side-panel')[0]!
    const rows = all(panel, (n) => n.nodeName === 'li')
    expect(rows.map((r) => r.textContent)).toEqual([
      '1 Jan 00:00, src/big.ts: 600 output tokens', '1 Jan 00:00, a reply: 200 output tokens', '1 Jan 00:00, src/small.ts: 100 output tokens',
    ])
    expect(rows.map((r) => r.children[0]!.attributes.href)).toEqual(['#work/event/big', '#work/event/reply', '#work/event/small'])
    expect(all(panel, (n) => n.attributes.href === '#problems/evidence?tag=high_cost').length).toBe(1)
    expect(all(panel, (n) => (n.attributes.href ?? '').startsWith('#problems/mistakes')).length).toBe(0)
  })

  test('the costliest step is listed even when the task was flagged for its time, by its first steps only', () => {
    const events = [
      CostFixture.ev({ id: 'first', ts: 1000, tokens: out(100), file_paths: ['src/first.ts'] }),
      CostFixture.ev({ id: 'late', ts: 2000, event_type: 'model_turn', raw_tool: '', tokens: out(600_000) }),
    ]
    const panel = byClass(renderAt('#work/cost?more=breakdown', { events, spend: spendOf(['first']) }), 'tm-side-panel')[0]!
    expect(all(panel, (n) => n.nodeName === 'li').map((n) => n.textContent)[0]).toBe('1 Jan 00:00, a reply: 600k output tokens')
  })

  test('a costly step with no logged tokens reads not measured, never 0', () => {
    const events = [CostFixture.ev({ id: 'a', task_id: 't2', ts: 1000, tokens: out(100) }), CostFixture.ev({ id: 'slow', ts: 2000, file_paths: ['src/slow.ts'] })]
    const panel = byClass(renderAt('#work/cost?more=breakdown', { events, spend: spendOf(['slow']) }), 'tm-side-panel')[0]!
    expect(all(panel, (n) => n.nodeName === 'li').map((n) => n.textContent)).toEqual(['1 Jan 00:00, src/slow.ts: output tokens not measured'])
  })

  test('a step with no logged tokens is not listed beside measured ones', () => {
    const events = [CostFixture.ev({ id: 'a', ts: 1000, tokens: out(100), file_paths: ['src/a.ts'] }), CostFixture.ev({ id: 'slow', ts: 2000, file_paths: ['src/slow.ts'] })]
    const panel = byClass(renderAt('#work/cost?more=breakdown', { events, spend: spendOf(['a', 'slow']) }), 'tm-side-panel')[0]!
    expect(all(panel, (n) => n.nodeName === 'li').map((n) => n.textContent)).toEqual(['1 Jan 00:00, src/a.ts: 100 output tokens'])
  })

  test('tokens logged under "unknown" or "<synthetic>" show as Not recorded, and a model with none is not listed', () => {
    const under = (id: string, model: string, n: number) => CostFixture.ev({ id, ts: 1000, tokens: out(n), actor: { kind: 'main', model } })
    const rowsOf = (events: ReturnType<typeof under>[]) => byClass(byClass(withEvents(events, '#work/cost?more=breakdown'), 'tm-side-panel')[0]!, 'tm-cost-split-row').map((r) => r.children[0]!.textContent)
    expect(rowsOf([under('a', 'model-a', 600), under('b', 'unknown', 300), under('c', 'model-idle', 0)])).toEqual(['Main agent', 'model-a', 'Not recorded'])
    expect(rowsOf([under('a', 'model-a', 600), under('b', '<synthetic>', 300)])).toEqual(['Main agent', 'model-a', 'Not recorded'])
  })

  const serialize = (n: FakeNode): string => n.nodeName === '#text' ? n.textContent
    : `<${n.nodeName}${Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')}>${n.children.map(serialize).join('')}</${n.nodeName}>`

  test('hostile text in a stage, an agent, a model, a file and a request stays text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const events = [
      CostFixture.ev({ id: 'ask', ts: 1000, event_type: 'user_prompt', raw_tool: '', prompt_tag: 'new_request', intent: hostile, stage: hostile }),
      CostFixture.ev({ id: 'a', ts: 2000, tokens: out(600), stage: hostile, file_paths: [hostile], actor: { kind: 'agent', agent_id: 'x', agent_type: hostile, model: hostile } }),
    ]
    const root = renderAt('#work/cost?more=breakdown', { events, spend: spendOf(['a']) })
    expect(all(root, (n) => ['script', 'img'].includes(n.nodeName.toLowerCase())).length).toBe(0)
    expect(byClass(root, 'tm-side-panel')[0]!.textContent).toContain(hostile)
  })

  test('names no old tab', () => {
    for (const hash of ['#work/cost', '#work/cost?view=time', '#work/cost?more=breakdown']) expect(OldTabScan.find(serialize(withEvents(CostFixture.events(TASKS), hash)))).toEqual([])
  })

  test('hover figures follow the pick', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    expect(title(root, '1:loop')).toStartWith('1 task where')
    expect(title(root, '1:ok')).toStartWith('1 task where')
    expect(title(root, '0:Test')).toBe('Output tokens written while the agent was testing: 1,000 tokens, 100% of what you picked.')
    const bandTitles = all(root, (n) => n.nodeName === 'title').map((n) => n.textContent)
    expect(bandTitles).toContain('A step kept failing and the task was not finished: 900 tokens, 90%.')
    expect(bandTitles).toContain('A step kept failing, but the task was finished: 0 tokens, 0%.')
  })

  test('labels in a column stay apart at the shortest plot height', () => {
    // the plot is at least 360px tall (cost-style); a big label is about 76px, a one-line one 22px, a link 22px
    const root = withEvents(CostFixture.events([...TASKS, { id: 'h', name: 'plan', stages: { Explore: 900, Ship: 900 }, finished: true, failing: false }]))
    for (const cls of ['tm-sk-lab0', 'tm-sk-lab1', 'tm-sk-lab2']) {
      const boxes = byClass(byClass(root, cls)[0]!, 'tm-sk-label').map((label) => {
        const top = (parseFloat(/top: ([\d.-]+)%/.exec(label.attributes.style!)![1]!) / 100) * 360
        const h = (hasClass(label.children[0]!, 'compact') ? 22 : 76) + (byClass(label, 'tm-sk-see').length ? 22 : 0)
        return { top, bottom: top + h }
      })
      boxes.forEach((b, i) => {
        expect(b.top).toBeGreaterThanOrEqual((i === 0 ? 0 : boxes[i - 1]!.bottom) - 0.5)
        expect(b.bottom).toBeLessThanOrEqual(360.5)
      })
    }
  })

  test('with no output tokens the tokens view says so and shows no figures', () => {
    const root = withEvents(CostFixture.events([{ id: 'a', name: 'quiet', stages: {}, finished: true, failing: false }]))
    expect(root.textContent).toContain('Nothing to show yet.')
    expect(root.textContent).toContain('No output tokens were recorded in this range.')
    expect(byClass(root, 'tm-num').length).toBe(0)
    expect(byClass(root, 'tm-cost-view').length).toBe(2)
  })

  test('with no active time the time view says so and shows no figures', () => {
    const root = withEvents([CostFixture.ev({ id: 'only', ts: 1000 })], '#work/cost?view=time')
    expect(root.textContent).toContain('No active time was recorded in this range.')
    expect(byClass(root, 'tm-num').length).toBe(0)
  })
})

describe('Work › Cost', () => {
  test('tokens view: the numbers row reads the total in words, the top third, per finished task and the median', () => {
    const root = withEvents(CostFixture.events(TASKS))
    // 10 thousand output tokens; a (5,000) alone reaches a third
    expect(nums(root)).toEqual(['10 thousand', '50%', '2,500', '1,050'])
    expect(root.textContent).toContain('of them used by 1 of the 6 tasks')
    expect(root.textContent).toContain('tokens per finished task; lost tokens not measured')
    expect(root.textContent).toContain('tokens in the middle task (the median)')
    expect(root.textContent).toContain('The agent was')
    expect(root.textContent).toContain('In tasks where')
    expect(root.textContent).toContain('Which ended')
  })

  test('picking "not finished" makes the numbers equal that node\'s total and task count', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    const picked = renderedAfterPick(root)
    expect(nums(picked)[0]).toBe('1,000')
    expect(nums(picked)[1]).toBe('10%')
    expect(nums(picked)[2]).toBe('2 of 6')
    expect(picked.textContent).toContain('output tokens in unfinished tasks')
    expect(picked.textContent).toContain('Where do my tokens go, in tasks that were not finished?')
    expect(share(picked, '2:not')).toBe('100%')
    expect(node(picked, '2:not').attributes['aria-pressed']).toBe('true')
    expect(picked.textContent).toContain('Showing only: not finished')
    // a second click undoes
    node(picked, '2:not').dispatch('click')
    expect(nums(renderedAfterPick(picked))[0]).toBe('10 thousand')
  })

  test('picks in two columns keep the intersection', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '1:loop').dispatch('click')
    node(renderedAfterPick(root), '2:not').dispatch('click')
    const picked = renderedAfterPick(root)
    // only c is both: a step kept failing and not finished
    expect(nums(picked)[0]).toBe('900')
    expect(nums(picked)[2]).toBe('1 of 6')
    expect(share(picked, '0:Test')).toBe('100%')
    // Show all undoes both
    all(picked, (n) => n.attributes['data-control'] === 'cost-show-all')[0]!.dispatch('click')
    expect(nums(renderedAfterPick(picked))[0]).toBe('10 thousand')
  })

  test('one pick per column: a second name in the same column replaces the first', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    node(renderedAfterPick(root), '2:fin').dispatch('click')
    const picked = renderedAfterPick(root)
    expect(nums(picked)[0]).toBe('9,000')
    expect(node(picked, '2:not').attributes['aria-pressed']).toBe('false')
  })

  test('a node with no flow reads "none"', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    const picked = renderedAfterPick(root)
    // no unfinished task wrote tokens while fixing or building
    expect(share(picked, '0:Fix')).toBe('none')
    expect(share(picked, '2:fin')).toBe('none')
    expect(node(picked, '2:fin').textContent).toContain('no tokens here')
  })

  test('the note names one task only when it holds over half of not finished', () => {
    const over = withEvents(CostFixture.events(TASKS))
    const note = byClass(over, 'tm-cost-note')[0]!.textContent
    expect(note).toContain('One task, “write down why we use cents”, is 90% of the tokens in unfinished tasks.')
    expect(note).toContain('Not finished does not mean wasted.')

    const even = TASKS.map((t) => (t.id === 'd' ? { ...t, stages: { Test: 900 } } : t))
    const evenNote = byClass(withEvents(CostFixture.events(even)), 'tm-cost-note')[0]!.textContent
    expect(evenNote).not.toContain('One task')
    expect(evenNote).toContain('Not finished does not mean wasted.')
  })

  test('a 300M-token project reads its total in words, with no long figure to overflow', () => {
    const big = TASKS.map((t) => ({ ...t, stages: Object.fromEntries(Object.entries(t.stages).map(([s, v]) => [s, v * 30_000])) }))
    const root = withEvents(CostFixture.events(big))
    expect(nums(root)[0]).toBe('300 million')
    for (const n of byClass(root, 'tm-num')) expect(n.textContent.length).toBeLessThanOrEqual(14)
    for (const n of byClass(root, 'tm-sk-meta')) expect(n.textContent).not.toMatch(/\d{7}/)
    expect(root.textContent).not.toContain('NaN')
  })

  test('the text table lists one row per flow', () => {
    const events = CostFixture.events(TASKS)
    const root = withEvents(events)
    const set = CostFlows.tokens(events, makeReportFixture().config)
    const bands = new Set<string>()
    for (const r of set.records) {
      bands.add(`0|${r.path[0]}|${r.path[1]}`)
      bands.add(`1|${r.path[1]}|${r.path[2]}`)
    }
    const table = byClass(root, 'tm-cost-table')[0]!
    const rows = all(table, (n) => n.nodeName === 'tr' && n.parentNode?.nodeName === 'tbody')
    expect(rows.length).toBe(bands.size)
  })

  test('nodes are buttons and the failing and not-finished nodes link to Work › Tasks filtered', () => {
    const root = withEvents(CostFixture.events(TASKS))
    expect(node(root, '1:loop').nodeName).toBe('button')
    const links = all(root, (n) => hasClass(n, 'tm-sk-see')).map((a) => a.attributes.href)
    expect(links.length).toBe(2)
    for (const href of links) expect(href.startsWith('#work/tasks?ids=')).toBe(true)
  })

  test('#compare/cost redirects to #work/cost, query kept', () => {
    expect(RouteRedirects.apply(ReportRouter.parse('#compare/cost?view=time'))).toEqual({ tab: 'work', section: 'cost', query: { view: 'time' } })
  })

  test('the whole app at #work/cost?view=time renders with the real router', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/cost?view=time')
    const active = byClass(root, 'tm-section-link').filter((a) => a.attributes['aria-current'] === 'page').map((a) => a.textContent)
    expect(active).toEqual(['Cost'])
    expect(byClass(root, 'tm-section-link').map((a) => a.textContent)).toEqual(['Flow', 'Tasks', 'Paths', 'Helpers', 'Cost'])
    const time = all(root, (n) => n.attributes['data-control'] === 'cost-view:time')[0]!
    expect(time.attributes['aria-current']).toBe('true')
    expect(byClass(root, 'tm-answer-h')[0]!.textContent).toContain('active time')
    const active0 = CostFlows.time(data.events, data.config).total
    expect(nums(root)[0]).toBe(Format.duration(active0))
    expect(root.textContent).toContain('The time went on')
    expect(root.textContent).toContain('with you')
  })

  test('Compare keeps only Before and after', () => {
    const root = renderAt('#compare/runs')
    expect(byClass(root, 'tm-section-link').map((a) => a.textContent)).toEqual(['Before and after'])
  })
})

/** the page re-renders inside its host on a pick; the root stays the same node */
function renderedAfterPick(root: FakeNode): FakeNode {
  return root
}
