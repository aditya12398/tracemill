import { describe, expect, test } from 'bun:test'

import { Format } from '../../viewer/client/format'
import { DemoData } from '../../demo/demo-data'
import { RankedFixCatalogue } from '../../fixes/ranked-fix-catalogue'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { FailureModeSummary } from '../report-data'
import { OverviewModel } from './overview-model'

const demo = DemoData.build()
const timed = demo.events.filter((e) => e.raw_tool === 'Bash' && (e.duration_ms ?? 0) > 0)
const older = timed.slice(0, 3)
const newer = timed.slice(3, 5)
const sum = (events: typeof timed): number => events.reduce((n, e) => n + e.duration_ms!, 0)
const mode = (id: string, stepIds: string[], lostMs: number): FailureModeSummary => ({ ...makeReportFixture().failureModes[0]!, id, name: id, count: stepIds.length, lostMs, stepIds, fixOptions: [] })
/** a log cut down to its newest part: every step of `older` is gone */
const cut = (modes: FailureModeSummary[]) => {
  const events = demo.events.filter((e) => !older.includes(e))
  return makeReportFixture({ events, failureModes: modes, truncated: { shown: events.length, total: demo.events.length } })
}

describe('OverviewModel.lostToMistakes', () => {
  test('counts each flagged step once', () => {
    const ids = newer.map((e) => e.id)
    const data = makeReportFixture({ events: demo.events, failureModes: [mode('loop', ids, 1), mode('rework', ids, 1)] })
    expect(OverviewModel.lostToMistakes(data)).toEqual({ ms: sum(newer), partial: false })
  })

  test('no flagged step among the kept ones: not measured, never 0', () => {
    expect(OverviewModel.lostToMistakes(cut([mode('loop', older.map((e) => e.id), sum(older))]))).toEqual({ ms: null, partial: true })
  })

  test('some flagged steps cut: the sum of the kept ones, marked partial', () => {
    const data = cut([mode('loop', [...older, ...newer].map((e) => e.id), sum([...older, ...newer]))])
    expect(OverviewModel.lostToMistakes(data)).toEqual({ ms: sum(newer), partial: true })
  })
})

describe('OverviewModel.mustFix under a cut log', () => {
  test('rows count from the same kept steps as the headline, and say so', () => {
    const data = cut([mode('loop', [...older, ...newer].map((e) => e.id), sum([...older, ...newer])), mode('rework', older.map((e) => e.id), sum(older))])
    const rows = OverviewModel.mustFix(data).filter((r) => !r.id.startsWith('rule:'))
    const kept = data.events.length.toLocaleString('en-US')
    expect(rows[0]!.meta).toBe(`${Format.duration(sum(newer))} lost in the newest ${kept} steps · 2 steps`)
    expect(rows[1]!.meta).toBe(`time lost not measured in the newest ${kept} steps · 3 steps`)
  })

  test('with every step kept, a row shows the figures of the whole project', () => {
    const data = makeReportFixture({ events: demo.events, failureModes: [mode('loop', newer.map((e) => e.id), 517_000)] })
    expect(OverviewModel.mustFix(data)[0]!.meta).toBe('8m 37s lost · 2 steps')
  })
})

describe('OverviewModel under a filter, with the whole log here', () => {
  const both = () => makeReportFixture({ events: demo.events, failureModes: [mode('loop', older.map((e) => e.id), sum(older)), mode('rework', newer.map((e) => e.id), sum(newer))] })

  test('a mistake with no step in the picked view is left out, not shown with the count of the whole project', () => {
    const rows = OverviewModel.mustFix(both(), newer).filter((r) => !r.id.startsWith('rule:'))
    expect(rows.map((r) => r.id)).toEqual(['rework'])
  })

  test('none of them in the picked view: nothing lost there, a true 0', () => {
    const picked = demo.events.filter((e) => !older.includes(e) && !newer.includes(e))
    expect(OverviewModel.mustFix(both(), picked).filter((r) => !r.id.startsWith('rule:'))).toEqual([])
    expect(OverviewModel.lostToMistakes(both(), picked)).toEqual({ ms: 0, partial: false })
  })
})

test('a broken rule opens that rule in Evidence', () => {
  const rows = OverviewModel.mustFix(makeReportFixture({ failureModes: [] })).filter((r) => r.id.startsWith('rule:'))
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) expect(row.href).toBe(`#problems/evidence/${row.id.slice('rule:'.length)}?tag=rules`)
})

describe('OverviewModel.fixText', () => {
  const option = (kind: 'hook' | 'claude_md' | 'guard', copy_text: string, over: object = {}) => ({
    ...makeReportFixture().failureModes[0]!.fixOptions[0]!, id: `m:${kind}`, kind, rank: 1, planned: false, copy_text, config_text: '', ...over,
  })
  const of = (...fixOptions: FailureModeSummary['fixOptions']) => OverviewModel.fixText({ ...mode('loop', [], 0), fixOptions })

  test('a hook comes before a line, and a line before a guard', () => {
    expect(of(option('guard', 'turn the guard on'), option('claude_md', 'Stop and ask.'), option('hook', 'echo hook'))).toBe('echo hook')
    expect(of(option('guard', 'turn the guard on'), option('claude_md', 'Stop and ask.'))).toBe('Stop and ask.')
  })

  test('a command names the published package; a line of text is left as it is', () => {
    expect(of(option('hook', 'tracemill guards on'))).toMatch(/^npx tracemill@\S+ guards on$/)
    expect(of(option('claude_md', 'Run tracemill guards on.'))).toBe('Run tracemill guards on.')
  })

  test('nothing installable: null', () => {
    expect(of()).toBeNull()
    expect(of(option('hook', 'echo', { planned: true }), option('guard', ''))).toBeNull()
  })

  test('for the repeated failing step, the guard that only warns is never offered first', () => {
    const fixOptions = new RankedFixCatalogue().options('loop', { evidence_step_ids: ['s1'], sessions: 1, proposals: [] })
    expect(OverviewModel.fixText({ ...mode('loop', [], 0), fixOptions })).toBe(fixOptions.find((o) => o.kind === 'claude_md')!.copy_text)
  })
})

describe('OverviewModel.drift', () => {
  test('a built-in rule broken in fewer than 3 tasks is not named', () => {
    const data = makeReportFixture({ events: demo.events.slice(0, 5) })
    expect(OverviewModel.drift(data).brokenRule).toBeNull()
  })
})
