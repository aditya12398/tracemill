import { describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../fixtures/report-fixture'
import { OverviewModel } from './overview-model'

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
    expect(view.headline).toBe('Your harness scores 72 out of 100, up 6. Going in circles is what holds it back most.')
    // the meta line also carries the failed share of tool calls and the token count (each left out when not recorded)
    expect(view.meta.startsWith(`demo-shop · last 30 days · ${expectedTasks} tasks in ${expectedSessions} sessions · `)).toBe(true)
    expect(view.meta).toMatch(/ · \d+% of tool calls failed/)
    expect(view.meta).toMatch(/ · [\d.]+k? tokens$/)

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

    expect(view.needsAttention).toHaveLength(3)
    expect(view.needsAttention[0]).toMatchObject({
      id: 'loop',
      title: 'Going in circles',
      stat: '6 times · 4m 10s lost',
      href: '#problems/causes/loop',
    })
    expect(view.needsAttention[1].stat).toBe('9 times · 3m 12s lost')
    expect(view.needsAttention[2].title).toBe('Spent a lot for little')
    expect(view.needsAttention[2].stat).toContain('64k tokens')
    expect(view.needsAttention[2].stat).toContain('4 steps')
    expect(view.needsAttention[2].stat).toContain('% of tokens')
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
      { ...data.events[0], id: 'e1', session_id: 's1', task_id: 't1', stage: 'Explore', ts: baseTs },
      { ...data.events[0], id: 'e2', session_id: 's1', task_id: 't1', stage: 'Build', ts: baseTs + 30_000 },
      { ...data.events[0], id: 'e3', session_id: 's1', task_id: 't1', stage: 'Test', ts: baseTs + 30_000 + idleMs + 60_000 },
    ]
    const view = OverviewModel.build(data, events)
    const build = view.timeByStage.find((s) => s.stage === 'Build')
    const testStage = view.timeByStage.find((s) => s.stage === 'Test')
    expect(build?.ms).toBe(30_000)
    expect(testStage?.ms ?? 0).toBe(0)
  })
})
