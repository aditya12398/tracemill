import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import type { ProcessEvent } from '../../../../hooks/process/event'
import type { ScoreResult } from '../../../score/score-result'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { ScoreTokensPane, type ScoreTokens } from './score-tokens-pane'

const g = globalThis as { document?: unknown }
let saved: unknown
beforeEach(() => { saved = g.document; g.document = new FakeDocument([]) })
afterEach(() => { g.document = saved })

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const circles = (n: FakeNode): FakeNode[] => all(n, (x) => x.nodeName === 'circle')

function events(session: string, tasks: number, output: number): ProcessEvent[] {
  return Array.from({ length: tasks }, (_, i) => ({
    v: 1, id: `${session}-${i}`, ts: 1_700_000_000_000 + i, run_id: 'r', session_id: session, task_id: `t${i}`, case: 'demo', stage: 'Build',
    event_type: 'tool_call', raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '',
    outcome: { status: 'ok' }, tokens: { input: 1, output, cache_read: 0, cache_write: 0 }, duration_ms: 1, commit_sha: '', source: 'live', approximate: false,
  }) as ProcessEvent)
}
const scored = (composite: number | null): ScoreResult => ({ composite } as ScoreResult)

const data = (): ScoreTokens => ScoreTokensPane.data(
  [...events('a', 6, 1500), ...events('b', 5, 2160), ...events('small', 4, 16_000), ...events('none', 2, 900)],
  DEFAULT_CONFIG, { a: scored(91.2), b: scored(81.1), small: scored(91.4), none: scored(null) }, { a: 'Languages' }, 87.2,
)

describe('ScoreTokensPane', () => {
  test('one point per scored session, each score the report scorer’s own', () => {
    const d = data()
    expect(d.points.map((p) => [p.id, p.score, p.tokens])).toEqual([['a', 91.2, 1500], ['b', 81.1, 2160], ['small', 91.4, 16_000]])
    expect(d.left).toBe(1)
  })

  test('one dot per session, open under 5 tasks, no shaded region', () => {
    const pane = ScoreTokensPane.render(data(), 'a', 'b') as unknown as FakeNode
    const dots = circles(pane)
    expect(dots.length).toBe(3)
    expect(dots.filter((x) => x.attributes.class!.includes('open')).map((x) => x.textContent))
      .toEqual(['Session small: score 91, 16,000 output tokens a task, 4 tasks. Under 5 tasks, so its score can swing a lot.'])
    expect(all(pane, (x) => x.nodeName === 'rect' || x.nodeName === 'polygon').length).toBe(0)
    expect(pane.textContent).toContain('above your usual score, 87')
  })

  test('the reading line names both differences with their base', () => {
    const pane = ScoreTokensPane.render(data(), 'a', 'b') as unknown as FakeNode
    expect(pane.textContent).toContain('B scored 10 points lower than A and used 44% more output tokens a task than A: down and right.')
    expect((ScoreTokensPane.render(data(), null, 'b') as unknown as FakeNode).textContent).toContain('The arrow shows when A and B are each one session with a score.')
  })

  test('says why there is no arrow for a --compare run, and that filters do not apply here', () => {
    const run = ScoreTokensPane.render(data(), 'a', null, { otherRun: true, filtered: true }) as unknown as FakeNode
    expect(run.textContent).toContain('A --compare run has no session score in this report, so no arrow is drawn.')
    expect(run.textContent).toContain('Every session is shown in full: session and stage filters do not apply here.')
    expect((ScoreTokensPane.render(data(), 'a', 'b') as unknown as FakeNode).textContent).not.toContain('filters do not apply')
  })

  test('the log axis contains every session', () => {
    for (const tokens of [[1350, 16_075], [900, 900], [1000, 300_000_000], [3, 7]]) {
      const [from, to] = ScoreTokensPane.domain(tokens)
      expect(from).toBeLessThanOrEqual(Math.min(...tokens))
      expect(to).toBeGreaterThanOrEqual(Math.max(...tokens))
      expect(to).toBeGreaterThan(from)
    }
    expect(ScoreTokensPane.domain([1350, 16_075])).toEqual([1000, 20_000])
    for (const dot of circles(ScoreTokensPane.render(data(), 'a', 'b') as unknown as FakeNode)) {
      expect(Number(dot.attributes.cx)).toBeGreaterThanOrEqual(36)
      expect(Number(dot.attributes.cx)).toBeLessThanOrEqual(424)
    }
  })
})
