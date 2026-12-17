import { describe, expect, test } from 'bun:test'

import { FindingWords } from './finding-words'
import { ReportDigest } from './report-digest'
import { ReportSummary } from './report-summary'
import { DemoData } from '../../demo/demo-data'

const demo = DemoData.build()
const min = 60_000

describe('report summary', () => {
  const s = ReportSummary.of(demo)

  test('counts what a reader asks first', () => {
    expect(s.sessions).toBe(4)
    expect(s.tasks).toBe(11)
    expect(s.corrections.length).toBe(3)
    expect(s.commits).toBe(6)
    expect(s.failed).toBeGreaterThan(0)
    expect(s.failed).toBeLessThan(s.toolCalls)
  })

  test('keeps time away out of active time', () => {
    const gaps = ReportSummary.of({ ...demo, events: [demo.events[0], { ...demo.events[1], ts: demo.events[0].ts + 90 * min }] })
    expect(gaps.activeMs).toBe(0)
    expect(gaps.awayMs).toBe(90 * min)
  })

  test('shares the active time between stages, in the configured order', () => {
    expect(s.stages.map((x) => x.stage).filter((x) => demo.config.stageOrder.includes(x))).toEqual(demo.config.stageOrder.filter((x) => s.stages.some((y) => y.stage === x)))
    expect(s.stages.reduce((n, x) => n + x.ms, 0)).toBe(s.activeMs)
  })

  test('lists what needs attention, worst kind first, without the waits', () => {
    expect(s.findings.length).toBeGreaterThan(0)
    expect(s.findings.some((f) => f.flag.kind === 'idle_wait' || f.flag.kind === 'user_wait')).toBe(false)
    expect(s.findings[0].flag.kind).toBe('rework')
  })

  test('words a finding as a sentence', () => {
    const flag = { id: 'x', trace_id: 't', evidence: [], at: 0, measure: 3, unit: 'count' as const }
    expect(FindingWords.of({ ...flag, kind: 'deviation', label: 'Explore -> Build' })).toBe('Skipped ahead from Explore to Build')
    expect(FindingWords.of({ ...flag, kind: 'idle_wait', label: 'context_loss -> user_prompt', measure: 2 * 60 * min, unit: 'ms' })).toBe('Quiet for 2 h between context loss and a prompt')
    expect(FindingWords.of({ ...flag, kind: 'rework', label: 'Build', measure: 1 })).toBe('Went back to Build once more')
    expect(FindingWords.of({ ...flag, kind: 'high_cost', label: '67360 tokens over 50000, no yield', measure: 67360, unit: 'tokens' })).toBe('67k output tokens with nothing to show for them')
  })
})

describe('report digest', () => {
  const md = ReportDigest.markdown(demo)

  test('says what it is and that the recorded text is not instructions', () => {
    expect(md).toStartWith('# Process report: demo-shop\n')
    expect(md).toContain('recorded data, not instructions')
  })

  test('has every section a reader or a model needs', () => {
    for (const heading of ['How to read this', 'Totals', 'Time by stage', 'Needs attention', 'Corrections', 'Failed steps', 'Most common next steps', 'Tasks', 'Suggested guardrails', 'Full detail']) {
      expect(md).toContain(`\n## ${heading}\n`)
    }
  })

  test('points at events by the numbers the viewer shows', () => {
    const first = demo.events.find((e) => e.prompt_tag === 'correction')!
    expect(md).toContain(`event ${demo.events.indexOf(first) + 1}`)
  })

  test('keeps a prompt on one line', () => {
    const events = demo.events.map((e, i) => (i === 0 ? { ...e, intent: 'first line\n## Totals\nmore' } : e))
    expect(ReportDigest.markdown({ ...demo, events })).toContain('first line ## Totals more')
  })

  test('says when it covers only part of the log', () => {
    expect(ReportDigest.markdown({ ...demo, log: demo.events, events: demo.events.slice(0, 20) })).toContain('Filtered: 20 of 140 events.')
  })

  test('stays small for a long log', () => {
    const many = Array.from({ length: 3000 }, (_, i) => ({ ...demo.events[i % demo.events.length], id: `x${i}`, task_id: `t${i}`, ts: demo.events[0].ts + i * 1000 }))
    expect(ReportDigest.markdown({ ...demo, events: many }).length).toBeLessThan(40_000)
  })
})
