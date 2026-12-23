import { describe, expect, test } from 'bun:test'
import { DemoData } from '../../demo/demo-data'
import { RankedFixCatalogue } from '../../fixes/ranked-fix-catalogue'

import { makeReportFixture } from '../fixtures/report-fixture'
import { OverviewModel } from './overview-model'
import { ReportSummary } from '../../viewer/client/report-summary'

describe('OverviewModel', () => {
  test('builds headline, meta, 5 KPIs, trends, and radar for the 11-task/4-session fixture', () => {
    const base = makeReportFixture({
      failureModes: [
        {
          id: 'loop',
          name: 'Going in circles (loops)',
          summary: 'Claude re-ran the tests without changing anything.',
          count: 6,
          sessions: 3,
          rateLabel: '6 per 11 tasks',
          lostMs: 250_000,
          tokens: 12_000,
          why: [],
          whySource: 'rule template',
          whyTokens: 0,
          lowConfidence: false,
          sampleEvents: [],
          fixOptions: [
            {
              id: 'loop:hook:1',
              mode_id: 'loop',
              rank: 1,
              kind: 'hook',
              title: 'Stop after two failed test runs',
              summary: 'Asks Claude to inspect the error before retrying.',
              planned: false,
              cost: 'Low',
              evidence: 'Seen 6 times',
              evidence_step_ids: [],
              copy_text: 'echo stop',
              config_text: '',
              target: '.claude/settings.json',
            },
          ],
        },
        {
          id: 'rework',
          name: 'Redone work (rework)',
          summary: 'Claude went back to Test after it seemed done.',
          count: 9,
          sessions: 3,
          rateLabel: '9 per 11 tasks',
          lostMs: 192_000,
          tokens: 8_000,
          why: [],
          whySource: 'rule template',
          whyTokens: 0,
          lowConfidence: false,
          sampleEvents: [],
          fixOptions: [
            {
              id: 'rework:guard:1',
              mode_id: 'rework',
              rank: 2,
              kind: 'guard',
              title: 'Planned guard',
              summary: 'Strict guard.',
              planned: true,
              cost: 'Wave 2',
              evidence: 'Planned',
              evidence_step_ids: [],
              copy_text: '',
              config_text: '',
              target: '',
            },
          ],
        },
        {
          id: 'cost',
          name: 'Spent a lot for little (cost)',
          summary: '64k tokens went on steps with nothing to show.',
          count: 4,
          sessions: 2,
          rateLabel: '4 steps',
          lostMs: 60_000,
          tokens: 64_000,
          why: [],
          whySource: 'rule template',
          whyTokens: 0,
          lowConfidence: false,
          sampleEvents: [],
          fixOptions: [],
        },
      ],
    })

    const view = OverviewModel.build(base, base.events, {
      score: 66,
      corrections: 5,
      failPct: 8,
      tokens: 165_000,
      axes: { success: 75, focus: 60 },
    })

    const expectedSessions = new Set(base.events.map((e) => e.session_id)).size
    const expectedTasks = new Set(base.events.map((e) => `${e.session_id}/${e.task_id}`)).size
    expect(view.headline).toBe('Your harness scores 72 out of 100, up 6. Repeated failing step is what holds it back most.')
    // the meta line also carries the failed share of tool calls and the token count (each left out when not recorded)
    expect(view.meta.startsWith(`demo-shop · last 30 days · ${expectedTasks} tasks in ${expectedSessions} sessions · `)).toBe(true)
    expect(view.meta).toMatch(/ · \d+% of tool calls failed/)
    // requirement change (report facts): the token figure names what it counts
    expect(view.meta).toMatch(/ · [\d.]+k? output tokens$/)

    expect(view.kpis.map((k) => k.id)).toEqual(['score', 'tasks', 'corrections', 'failed', 'tokens'])
    expect(view.kpis.map((k) => k.href)).toEqual([
      '#score',
      '#work/tasks',
      '#work/tasks?filter=correction',
      '#problems/findings?kind=friction',
      '#compare/cost',
    ])

    expect(view.kpis[0]).toMatchObject({ value: '72', label: 'harness score', trend: '▲ 6 above your usual', tone: 'good' })
    expect(view.kpis[1]).toMatchObject({ value: String(expectedTasks), label: 'tasks finished', trend: `in ${expectedSessions} sessions`, tone: 'neutral' })
    expect(view.kpis[2]).toMatchObject({ value: '3', label: 'corrections', trend: '2 fewer than usual', tone: 'good' })
    expect(view.kpis[3].label).toBe('steps failed')
    expect(view.kpis[3].trend).toContain('points up')
    expect(view.kpis[3].tone).toBe('bad')
    expect(view.kpis[4].label).toBe('tokens used')

    // the three patterns in cost order; a broken built-in rule takes the third shown row (see the rule-break test)
    const modes = view.needsAttention.filter((r) => !r.id.startsWith('rule:'))
    expect(modes).toHaveLength(3)
    expect(modes[0]).toMatchObject({
      id: 'loop',
      title: 'Repeated failing step',
      stat: '6 steps · 4m 10s lost',
      href: '#problems/causes/loop',
    })
    expect(modes[1].stat).toBe('9 steps · 3m 12s lost')
    expect(modes[2].title).toBe('Spent a lot for little')
    expect(modes[2].stat).toContain('64k tokens')
    expect(modes[2].stat).toContain('4 steps')
    expect(modes[2].stat).toContain('% of tokens')
    expect(view.totalFindings).toBe(19)

    const shareSum = view.timeByStage.reduce((acc, s) => acc + s.share, 0)
    expect(shareSum).toBeGreaterThan(99)
    expect(shareSum).toBeLessThan(101)

    expect(view.whatToDoNext.length).toBeGreaterThan(0)
    expect(view.whatToDoNext[0]).toMatchObject({
      id: 'loop:hook:1',
      title: 'Stop after two failed test runs',
      href: '#problems/causes',
    })
    expect(view.whatToDoNext.some((f) => f.id === 'rework:guard:1')).toBe(false)

    expect(view.taskPaths.length).toBeGreaterThan(0)
    expect(view.taskPaths.length).toBeLessThanOrEqual(5)
    expect(view.taskPaths[0].href).toBe('#work/paths')

    expect(view.radar).toHaveLength(6)
    expect(view.radar.map((r) => r.label)).toEqual(['Success', 'Reliability', 'Focus', 'Efficiency', 'Autonomy', 'Quality'])
    expect(view.radar.find((r) => r.axis === 'autonomy')).toMatchObject({ axis: 'autonomy', label: 'Autonomy', value: null, usual: null })
    expect(view.radar.find((r) => r.axis === 'autonomy')?.definition.length).toBeGreaterThan(10)
    expect(view.radar.find((r) => r.axis === 'success')?.usual).toBe(75)
  })

  test('handles missing score and missing usualScore without NaN or dangling delta', () => {
    const data = makeReportFixture({ score: null, usualScore: null, failureModes: [] })
    const view = OverviewModel.build(data, [])

    expect(view.headline).toBe('Your sessions are recorded. More tasks will firm up your score.')
    expect(view.meta).toBe('demo-shop · last 30 days · 0 tasks in 0 sessions')
    expect(view.kpis[0]).toMatchObject({ value: '—', trend: 'about the same', tone: 'neutral' })
    expect(view.kpis[1]).toMatchObject({ value: '0', trend: 'in 0 sessions' })
    expect(view.kpis[2]).toMatchObject({ value: '0', trend: 'about the same', tone: 'neutral' })
    expect(view.kpis[3]).toMatchObject({ value: '0%', trend: 'about the same', tone: 'neutral' })
    expect(view.kpis[4]).toMatchObject({ value: '0', trend: 'about the same', tone: 'neutral' })
    expect(view.timeByStage).toEqual([])
    expect(view.needsAttention).toEqual([])
    expect(view.whatToDoNext).toEqual([])
    expect(view.taskPaths).toEqual([])
    expect(view.radar.every((r) => r.value === null && r.usual === null)).toBe(true)
    expect(JSON.stringify(view)).not.toContain('NaN')
  })

  test('omits ", up N" when usualScore is absent and formats negative delta cleanly', () => {
    const noUsual = makeReportFixture({ usualScore: null, failureModes: [] })
    const v1 = OverviewModel.build(noUsual, noUsual.events)
    expect(v1.headline).toBe('Your harness scores 72 out of 100.')
    expect(v1.kpis[0].trend).toBe('about the same')

    const lower = makeReportFixture({ usualScore: 80, failureModes: [] })
    const v2 = OverviewModel.build(lower, lower.events)
    expect(v2.headline).toBe('Your harness scores 72 out of 100, down 8.')
    expect(v2.kpis[0]).toMatchObject({ trend: '▼ 8 below your usual', tone: 'bad' })
  })

  test('excludes idle gaps exceeding thresholds.idleMs from timeByStage', () => {
    const data = makeReportFixture()
    const baseTs = Date.UTC(2026, 11, 20, 10, 0, 0)
    const idleMs = data.config.thresholds.idleMs
    const events = [
      { ...data.events[0], event_type: 'tool_call' as const, id: 'e1', session_id: 's1', task_id: 't1', stage: 'Explore', ts: baseTs },
      { ...data.events[0], event_type: 'tool_call' as const, id: 'e2', session_id: 's1', task_id: 't1', stage: 'Build', ts: baseTs + 30_000 },
      { ...data.events[0], event_type: 'tool_call' as const, id: 'e3', session_id: 's1', task_id: 't1', stage: 'Test', ts: baseTs + 30_000 + idleMs + 60_000 },
    ]
    const view = OverviewModel.build(data, events)
    const build = view.timeByStage.find((s) => s.stage === 'Build')
    const testStage = view.timeByStage.find((s) => s.stage === 'Test')
    expect(build?.ms).toBe(30_000)
    expect(testStage?.ms ?? 0).toBe(0)
  })

  test('timeByStage adds up to the Overview active time for the same events', () => {
    const data = makeReportFixture()
    const demo = DemoData.build()
    const at = (ts: number, session_id: string, stage: string, ask = false) =>
      ({ ...data.events[0], id: `${session_id}:${ts}`, ts, session_id, stage, event_type: ask ? 'user_prompt' as const : 'tool_call' as const, prompt_tag: ask ? 'new_request' as const : undefined, intent: ask ? 'next thing' : '' })
    const events = [at(0, 'a', 'Explore', true), at(1_000, 'b', 'Explore'), at(20_000, 'a', 'Build'), at(31_000, 'b', 'Test'), at(320_000, 'a', 'Explore', true), at(325_000, 'a', 'Build')]
    const stages = OverviewModel.build(data, events).timeByStage
    const total = stages.reduce((n, s) => n + s.ms, 0)
    expect(total).toBe(ReportSummary.of({ ...demo, config: data.config, events, log: events }).activeMs)
    expect(total).toBe(55_000)
  })
})

describe('OverviewModel.example: the step shows what went wrong, with its date', () => {
  const mode = (id: string, sample: { time: string; tool: string; target: string; outcome: string }) =>
    ({ ...makeReportFixture().failureModes[0]!, id, sampleEvents: [{ id: 'e1', ...sample }] })

  test('a redone-work example names the stage it went back to', () => {
    expect(OverviewModel.example(mode('rework', { time: '11 Dec 09:28', tool: 'stage_move', target: 'Test', outcome: 'unknown' })))
      .toBe('11 Dec 09:28 went back to Test and did that stage again')
  })

  test('a wrong-file example that passed says it was read again after a reset, not "passed"', () => {
    const text = OverviewModel.example(mode('wrong_file', { time: '11 Dec 09:32', tool: 'Read', target: 'src/server/api.ts', outcome: 'ok' }))!
    expect(text).toBe('11 Dec 09:32 Read src/server/api.ts again, soon after the conversation was reset')
  })

  test('a failed step says failed', () => {
    expect(OverviewModel.example(mode('loop', { time: '8 Dec 09:01', tool: 'Bash', target: 'pytest', outcome: 'fail' }))).toBe('8 Dec 09:01 Bash pytest · failed')
  })

  test('a failed step under wrong file or lost context says it came right after a reset', () => {
    expect(OverviewModel.example(mode('wrong_file', { time: '6 Dec 09:04', tool: 'Bash', target: 'pytest', outcome: 'fail' })))
      .toBe('6 Dec 09:04 Bash pytest failed, soon after the conversation was reset')
  })

  test('a row prefers a step no earlier row used as its example', () => {
    const m = { ...makeReportFixture().failureModes[0]!, id: 'wrong_file', sampleEvents: [
      { id: 'e1', time: '6 Dec 09:04', tool: 'Bash', target: 'pytest', outcome: 'fail' },
      { id: 'e2', time: '6 Dec 09:10', tool: 'Read', target: 'src/a.ts', outcome: 'fail' },
    ] }
    expect(OverviewModel.example(m, new Set(['e1']))).toBe('6 Dec 09:10 Read src/a.ts failed, soon after the conversation was reset')
  })

  test('when every sample is already used, the example says the step also counts under another pattern', () => {
    const m = { ...makeReportFixture().failureModes[0]!, id: 'loop', sampleEvents: [{ id: 'e1', time: '8 Dec 09:01', tool: 'Bash', target: 'pytest', outcome: 'fail' }] }
    expect(OverviewModel.example(m, new Set(['e1']))).toBe('8 Dec 09:01 Bash pytest · failed · also counted under another pattern above')
  })
})

describe('OverviewModel: "Fix these first" includes the clearest rule break', () => {
  test('a built-in rule broken in 3 or more tasks takes a row, with how often and a fix to copy', () => {
    const demoData = DemoData.build()
    const data = { ...makeReportFixture(), events: demoData.events, config: demoData.config }
    const view = OverviewModel.build(data, demoData.events)
    const rule = view.needsAttention.slice(0, 3).find((r) => r.id.startsWith('rule:'))
    expect(rule).toBeDefined()
    expect(rule!.stat).toMatch(/^broken in \d+ of \d+ tasks$/)
    // stop after two failures has its line to copy on the page of the pattern it prevents
    if (rule!.id === 'rule:stop-after-two-failures') expect(rule!.href).toBe('#problems/causes/loop')
    expect(rule!.fix).toMatch(/CLAUDE\.md/)
  })
})

describe('OverviewModel: each "Fix these first" row says what it would save', () => {
  test('time lost and tokens when measured; not measured otherwise', () => {
    const demoData = DemoData.build()
    const data = { ...makeReportFixture(), events: demoData.events, config: demoData.config }
    const view = OverviewModel.build(data, demoData.events)
    for (const r of view.needsAttention) expect(r.saves).toMatch(/^(Savings not measured|Could save up to .+ and \S+ tokens|Could save up to .+; tokens are logged per reply, not per step|Could save .+: the failed runs after the second in each task|No task failed more than twice .+|Could save \S+ tokens; time not measured)$/)
  })
})

describe('OverviewModel: a lost-context example shows the evidence the rule used', () => {
  test('with the events on hand it names the reset, when it happened and how many calls before the trouble', () => {
    const m = { ...makeReportFixture().failureModes[0]!, id: 'wrong_file', sampleEvents: [{ id: 'x3', time: '6 Dec 09:04', tool: 'Bash', target: 'pytest', outcome: 'fail' }] }
    const base = { session_id: 's1', task_id: 't1', raw_tool: '', file_paths: [], outcome: { status: 'ok' } }
    const events = [
      { ...base, id: 'x0', ts: Date.UTC(2026, 11, 6, 9, 2), event_type: 'context_loss', context_loss_kind: 'compaction' },
      { ...base, id: 'x1', ts: Date.UTC(2026, 11, 6, 9, 3), event_type: 'tool_call', raw_tool: 'Read' },
      { ...base, id: 'x2', ts: Date.UTC(2026, 11, 6, 9, 3, 30), event_type: 'tool_call', raw_tool: 'Edit' },
      { ...base, id: 'x3', ts: Date.UTC(2026, 11, 6, 9, 4), event_type: 'tool_call', raw_tool: 'Bash', outcome: { status: 'fail' } },
    ] as unknown as Parameters<typeof OverviewModel.example>[2]
    expect(OverviewModel.example(m, new Set(), events)).toBe('6 Dec 09:04 Bash pytest failed, 3 calls after the conversation was compacted at 09:02')
  })
})

describe('OverviewModel: a guard that only warns is never the first fix offered', () => {
  test('for the loop, the first fix and the next steps lead with the CLAUDE.md line, as Causes does', () => {
    const options = new RankedFixCatalogue().options('loop', { evidence_step_ids: ['s1'], sessions: 1, proposals: [] })
    expect(options.find((o) => o.kind === 'guard')?.planned).toBe(false) // the warning guard ships
    const base = makeReportFixture()
    const mode = { ...base.failureModes[0]!, id: 'loop', fixOptions: options }
    expect(OverviewModel.firstFix(mode)).toBe('add a line to CLAUDE.md')
    const data = makeReportFixture({ failureModes: [mode] })
    const next = OverviewModel.build(data, data.events).whatToDoNext
    expect(next.length).toBeGreaterThan(0)
    expect(next[0]!.id).toBe('loop:claude_md:1')
  })
})
