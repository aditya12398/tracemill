import { describe, expect, test } from 'bun:test'

import { FindingWords } from './finding-words'
import { ReportDigest } from './report-digest'
import { ReportSummary } from './report-summary'
import { DemoData } from '../../demo/demo-data'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison } from '../../../hooks/process/analysis/comparison'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TaskProfiler } from '../../../hooks/process/analysis/task-profiler'

const demo = DemoData.build()
const min = 60_000

describe('report summary', () => {
  const s = ReportSummary.of(demo)

  test('counts what a reader asks first', () => {
    expect(s.sessions).toBe(6)
    expect(s.tasks).toBe(26)
    expect(s.corrections.length).toBe(3)
    expect(s.commits).toBe(23)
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

  test('gives the same active time as Compare, leaving out the wait before a new request', () => {
    const at = (ts: number, session_id: string, over: Partial<ProcessEvent> = {}): ProcessEvent =>
      ({ ...demo.events[0], id: `${session_id}:${ts}`, ts, session_id, run_id: 'r', event_type: 'tool_call', prompt_tag: undefined, ...over })
    const ask = { event_type: 'user_prompt', prompt_tag: 'new_request' } as const
    // two sessions at once: 6 min of work in one (after a 5 min wait for the next request), 2 min in the other
    const events = [at(0, 'a', ask), at(1 * min, 'b'), at(2 * min, 'a'), at(3 * min, 'b'), at(7 * min, 'a', ask), at(8 * min, 'a', { prompt_tag: 'approval', event_type: 'user_prompt' }), at(11 * min, 'a')]
    const compare = RunComparison.summarize(events, 'r', { mapper: ActivityMapper.shared(demo.config.mapping), config: demo.config })
    const overview = ReportSummary.of({ ...demo, events, log: events })
    expect(compare.total.ms).toBe(8 * min)
    expect(overview.activeMs).toBe(compare.total.ms)
    expect(overview.awayMs).toBe(0)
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
    expect(ReportDigest.markdown({ ...demo, log: demo.events, events: demo.events.slice(0, 20) })).toContain(`Filtered: 20 of ${demo.events.length} events.`)
  })

  test('stays small for a long log', () => {
    const many = Array.from({ length: 3000 }, (_, i) => ({ ...demo.events[i % demo.events.length], id: `x${i}`, task_id: `t${i}`, ts: demo.events[0].ts + i * 1000 }))
    expect(ReportDigest.markdown({ ...demo, events: many }).length).toBeLessThan(40_000)
  })
})

describe('report digest: off track and rough handoff', () => {
  const base = demo.events[0]
  const mk = (id: string, i: number, over: Partial<ProcessEvent>): ProcessEvent => ({
    ...base, id, ts: base.ts + i * 1000, session_id: 'drift-s', task_id: 'drift-t', event_type: 'tool_call', stage: 'Build',
    raw_tool: '', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, ...over,
  })
  const events: ProcessEvent[] = [
    mk('p1', 0, { raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } }),
    mk('e1', 1, { raw_tool: 'Edit', file_paths: ['tests/test_app.py'] }),
    mk('h1', 2, { event_type: 'context_loss', context_loss_kind: 'compaction' }),
    mk('f1', 3, { raw_tool: 'Bash', command_head: 'ls', outcome: { status: 'fail' } }),
  ]
  const data = { ...demo, events, log: events }

  test('names both findings with the event numbers they point at', () => {
    const md = ReportDigest.markdown(data)
    expect(md).toContain('- Changed a test after it failed, before the code: events 1, 2')
    expect(md).toContain('- After a handoff: a step failed: events 3, 4')
  })

  test('words both kinds as sentences', () => {
    const flag = { id: 'x', trace_id: 't', evidence: [], at: 0, measure: 30, unit: 'count' as const }
    expect(FindingWords.of({ ...flag, kind: 'drift', label: 'stall' })).toBe('30 steps with no edit, commit or passing test')
    expect(FindingWords.of({ ...flag, kind: 'drift', label: 'test_first', measure: 1 })).toBe('Changed a test after it failed, before the code')
    expect(FindingWords.of({ ...flag, kind: 'handoff_gap', label: 'failed+corrected+reread', measure: 4 })).toBe('After a handoff: a step failed and you corrected it and files were read again')
  })

  test('the detours of the task profile stay at 0 without loops or rework', () => {
    expect(TaskProfiler.of(events, demo.config).every((p) => p.detours === 0)).toBe(true)
  })
})
