import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../viewer/fixtures/fake-dom'
import { DefaultPages } from './client/default-pages'
import type { PageContext } from './client/page-registry'
import { ReportShell } from './client/report-shell'
import { ReportState } from './client/report-state'
import { ListMemory } from './client/ui/templates/list-memory'
import { CrossPageFixture } from './fixtures/cross-page-fixture'
import type { ReportData } from './report-data'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let data: ReportData

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const cls = (n: FakeNode, name: string): FakeNode[] => all(n, (x) => (x.attributes.class ?? '').split(' ').includes(name))

function page(hash: string, report = data): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, report, DefaultPages.create())
  return root
}

/** the row of Must fix that opens a mistake */
const mustFix = (id: string): string =>
  cls(page('#overview'), 'tm-otp-row').find((r) => cls(r, 'tm-otp-name')[0]!.attributes.href === `#problems/mistakes/${id}`)!.textContent

/** what Mistakes shows for one mistake, without the page around it */
const story = (id: string): string => cls(page(`#problems/mistakes/${id}`), 'tm-t2-detail')[0]!.textContent
const drop = (part: string, report = data): string => cls(page('#score', report), 'tm-wf-drop').find((r) => r.textContent.startsWith(part))!.textContent

beforeAll(async () => { data = await CrossPageFixture.data() })
beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  g.window = { onkeydown: null, onhashchange: null }
  ListMemory.clear()
})
afterEach(() => { [g.document, g.location, g.localStorage, g.window] = saved })

/** 14 tasks fail the same test three times: 42 calls of 10 seconds, each a repeated step and a tool error */
describe('every page tells the same story', () => {
  test('the fixture has a session with steps under two case names, and calls under two mistakes', () => {
    const cases = new Map<string, Set<string>>()
    for (const e of data.events) cases.set(e.session_id, (cases.get(e.session_id) ?? new Set()).add(e.case))
    expect([...cases.values()].filter((c) => c.size === 2).length).toBe(1)
    const steps = (id: string): Set<string> => new Set(data.failureModes.find((m) => m.id === id)!.stepIds!.map((s) => s.replace(':err', '')))
    expect([...steps('loop')].filter((s) => steps('tool_error').has(s)).length).toBe(42)
  })

  test('a repeated failing step: the same 42 steps on Overview, Mistakes and Score', () => {
    expect(mustFix('loop')).toContain('42 steps')
    expect(story('loop')).toContain('Open all 42 ›')
    expect(drop('Reliability')).toContain('A step that kept failing 42')
  })

  test('a tool error: the same 42 on Overview, Mistakes, Score and Evidence, though each call is a repeated step too', () => {
    expect(mustFix('tool_error')).toContain('42 steps')
    expect(story('tool_error')).toContain('Open all 42 ›')
    expect(drop('Reliability')).toContain('tool error 42')
    const evidence = cls(page('#problems/evidence?tag=friction'), 'tm-t3-detail')[0]!.textContent
    expect(evidence).toContain('42times')
  })

  test('a call and its logged error are one step in the total, on Overview and Mistakes', () => {
    expect(page('#problems/mistakes?more=method').textContent).toContain('42 steps with a problem in all.')
    expect(page('#overview?more=method').textContent).toContain('See all 42 steps with a problem')
  })

  test('the order of the mistakes changes no count', () => {
    const turned = { ...data, failureModes: [...data.failureModes].reverse() }
    expect(drop('Reliability', turned)).toBe(drop('Reliability'))
    expect(drop('Focus', turned)).toBe(drop('Focus'))
  })

  test('the panel of a part repeats its row', () => {
    expect(drop('Focus')).toContain('42 steps redone or failing again, in 6 of 6 sessions')
    expect(cls(page('#score?more=part-focus'), 'tm-side-panel')[0]!.textContent).toContain('42 steps redone or failing again, in 6 of 6 sessions. A step that kept failing 42.')
  })

  test('the tasks a mistake hit are counted out of the same tasks, those of a session that moved folder included', () => {
    expect(data.scopeTasks).toBe(22)
    expect(story('loop')).toContain('14 of 24')
  })

  test('the scorer names the finished task with no commit, and scores the tasks before and after a rule apart', () => {
    expect(data.scoreExtras!.unsuccessful).toEqual(['cross-5-session/t2'])
    expect(data.scoreExtras!.rules.map((r) => [r.id, r.before?.tasks, r.after?.tasks])).toEqual([['r1', 10, 12]])
  })

  test('the time lost is the same on Overview and Mistakes', () => {
    expect(mustFix('loop')).toContain('7m 0s lost')
    expect(cls(page('#overview'), 'tm-stat').map((s) => s.textContent).join(' ')).toContain('7m 0s')
    expect(story('loop')).toContain('7m 0slost, of 7m 0s in all')
  })

  test('the rule gets the same rates and the same verdict on Mistakes and Score', () => {
    expect(story('loop')).toContain('Tested the rule “Stop after two failures”. Fewer steps since the rule: 275 per 100 tasks in 12 tasks before, 75 in 12 since. It came after the rule. That does not show the rule caused it.')
    const score = cls(page('#score'), 'tm-rule')[0]!.textContent
    for (const part of ['275 → 75', '12 tasks before, 12 after', 'Fewer steps since the rule.', 'That does not show the rule caused it.']) expect(score).toContain(part)
  })

  test('a session with no name reads "Session" and the start of its id on Compare and Score, never the whole id', () => {
    const ids = [...new Set(data.events.map((e) => e.session_id))]
    // the fixture's ids differ in their 7th character, so 8 are enough
    const short = (id: string): string => `Session ${id.slice(0, 8)}`
    const compare = page('#compare/runs')
    expect(compare.textContent).toContain(short(ids[0]!))
    const tab = all(compare, (n) => n.attributes['data-tab'] === 'score')[0]!
    tab.dispatch('click')
    const score = page('#score?more=method')
    all(score, (n) => n.attributes['data-scope'] === 'session')[0]!.dispatch('click')
    expect(all(score, (n) => n.attributes['data-control'] === 'session-pick')[0]!.textContent).toContain(short(ids[0]!))
    expect(score.textContent).toContain('Showing one session: Session cross-')
    for (const root of [compare, score]) for (const id of ids) expect(root.textContent).not.toContain(id)
  })

  test('the harness gap whose calls are all repeated steps is named in that mistake, with its count, and not listed again', () => {
    expect(data.harness!.gaps.length).toBe(1)
    const root = page('#problems/mistakes/loop?more=mistake')
    expect(cls(root, 'tm-t2-item').length).toBe(data.failureModes.length)
    expect(cls(root, 'tm-mistake-gap').map((n) => n.textContent)).toEqual(['Bash bun test failed. Seen 42 times in 14 tasks.'])
  })
})

describe('when sessions or a filter are picked', () => {
  const WHOLE = 'This page shows the whole project.'
  /** a page as the shell draws it once the reader has narrowed the view to some steps */
  function narrowed(tab: 'overview' | 'score' | 'problems', section: string, keep: (e: ReportData['events'][number]) => boolean): string {
    g.location = { hash: `#${tab}/${section}` }
    const host = (g.document as FakeDocument).createElement('div')
    const ctx: PageContext = {
      data, events: data.events.filter(keep), route: { tab, section }, state: new ReportState(), navigate: () => {}, rerender: () => {},
    }
    DefaultPages.create().get(tab, section)!(host as unknown as HTMLElement, ctx)
    return host.textContent
  }
  const oneSession = (e: ReportData['events'][number]): boolean => e.session_id === 'cross-0-session'

  test.each([['score', 'score'], ['problems', 'mistakes'], ['problems', 'files']] as const)('%s/%s says it shows the whole project, and only then', (tab, section) => {
    expect(narrowed(tab, section, oneSession)).toContain(WHOLE)
    expect(narrowed(tab, section, () => true)).not.toContain(WHOLE)
  })

  test('Overview says that its score, and what is said of it, are for the whole project', () => {
    const some = narrowed('overview', 'main', oneSession)
    expect(some).toMatch(/Doing \w+ across the whole project, /)
    expect(some).toContain('score out of 100, for the whole project')
    expect(narrowed('overview', 'main', () => true)).not.toContain('whole project')
  })

  test('Must fix counts the picked session only', () => {
    // three of its four tasks fail the test three times
    expect(narrowed('overview', 'main', oneSession)).toContain('1m 30s lost')
    expect(narrowed('overview', 'main', (e) => e.id.startsWith('c0-0-'))).not.toContain('Repeated failing step')
  })
})
