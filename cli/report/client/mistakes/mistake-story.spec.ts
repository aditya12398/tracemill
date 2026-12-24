import { expect, spyOn, test } from 'bun:test'

import { RuleEffect, type AppliedRule } from '../../../../hooks/process/analysis/rule-effect'
import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import type { ProcessEvent } from '../../../../hooks/process/event'
import type { FailureModeSummary, ReportData } from '../../report-data'
import { makeReportFixture } from '../../fixtures/report-fixture'
import type { HarnessData, HarnessFix, HarnessGap } from '../harness/harness-data'
import { HarnessSample } from '../harness/harness-sample'
import { MistakeStory, type Mistake, type Stage, type StageName } from './mistake-story'

const START = Date.UTC(2026, 11, 1, 9)
const RULE_AT = START + 100 * 60_000

function call(id: string, task: string, ts: number, status: 'ok' | 'fail' = 'fail'): ProcessEvent {
  return {
    v: 1, id, run_id: 'r', session_id: `s-${task}`, task_id: task, case: 'c', stage: 'Build', event_type: 'tool_call',
    raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: [], actor: { kind: 'main' }, intent: '',
    outcome: { status }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 1000,
    commit_sha: '', source: 'live', approximate: false, ts,
  } as unknown as ProcessEvent
}

/** `n` tasks from `from`, each with three runs of the tests; failing runs make a loop finding */
function tasks(prefix: string, n: number, from: number, status: 'ok' | 'fail'): ProcessEvent[] {
  return Array.from({ length: n }, (_, t) => [0, 1, 2].map((i) => call(`${prefix}${t}-${i}`, `${prefix}${t}`, from + t * 60_000 + i * 1000, status))).flat()
}

function cause(id: string, stepIds: string[], extra: Partial<FailureModeSummary> = {}): FailureModeSummary {
  return { id, name: `name of ${id}`, count: stepIds.length, sessions: 2, lostMs: 5000, tokens: 700, why: ['It failed.', 'It ran again.'], fixOptions: [], stepIds, ...extra } as unknown as FailureModeSummary
}

function data(failureModes: FailureModeSummary[], events: ProcessEvent[], applied: AppliedRule[] = []): ReportData {
  return { failureModes, events, applied, config: DEFAULT_CONFIG } as unknown as ReportData
}

function rule(kinds: AppliedRule['kinds']): AppliedRule {
  return { id: 'r1', text: 'Stop after two failures', target: 'CLAUDE.md', kinds, ts: RULE_AT }
}

function recorded(gaps: HarnessGap[] = [], fixes: HarnessFix[] = []): HarnessData {
  return { source: 'recorded', model: 'm', harness: 'h', baseline: null, rounds: [], fixes, gaps }
}

/** every failed call, as the assigner flags a loop */
const failed = (events: ProcessEvent[]): string[] => events.filter((e) => e.outcome.status === 'fail').map((e) => e.id)

const stage = (m: Mistake, name: StageName): Stage => m.stages.find((s) => s.name === name)!

test('real report shows recorded stages only', () => {
  const report = makeReportFixture({ applied: [] })
  const out = MistakeStory.build(report, null)
  expect(out.length).toBe(report.failureModes.length)
  for (const m of out) {
    expect(m.source).toBe('recorded')
    expect(m.stages.map((s) => s.name)).toEqual(['seen', 'why', 'fix', 'tested', 'kept'])
    expect(stage(m, 'tested')).toEqual({ name: 'tested', state: 'not-yet', note: 'Not tested yet.' })
    expect(stage(m, 'kept').state).toBe('not-yet')
  }
})

test('a cause tells what was seen, why, and the fix on offer', () => {
  const events = [call('a', 't1', START), call('b', 't2', START + 86_400_000)]
  const option = { id: 'loop:hook:1', kind: 'hook', title: 'Stop repeats', planned: false, copy_text: 'tracemill guards on loop' }
  const [m] = MistakeStory.build(data([cause('loop', ['b', 'a', 'a:err'], { fixOptions: [option] as never })], events), null)
  expect(m).toMatchObject({ id: 'loop', title: 'name of loop', lostMs: 5000, tokens: null, tasksHit: 2, sessions: 2, fixCommand: 'npx tracemill@beta guards on loop', fixKind: 'command' })
  expect(stage(m!, 'seen')).toEqual({ name: 'seen', state: 'done', when: '1 Dec 09:00', note: 'Flagged in 2 tasks. First 1 Dec 09:00, last 2 Dec 09:00.' })
  expect(stage(m!, 'why')).toEqual({ name: 'why', state: 'done', note: 'It failed. It ran again.' })
  expect(stage(m!, 'fix')).toEqual({ name: 'fix', state: 'done', note: 'Offered: Stop repeats' })
})

test('an option with no command of its own is recorded with fix accept', () => {
  const option = { id: 'loop:claude_md:1', kind: 'claude_md', title: 'A line', planned: false, copy_text: 'Stop.' }
  const [m] = MistakeStory.build(data([cause('loop', [], { fixOptions: [option] as never })], []), null)
  expect([m!.fixCommand, m!.fixKind]).toEqual(['npx tracemill@beta fix accept loop:claude_md:1', 'record'])
})

test('a planned fix is not offered as ready', () => {
  const option = { id: 'loop:guard:1', kind: 'guard', title: 'Block', planned: true, copy_text: '' }
  const [m] = MistakeStory.build(data([cause('loop', [], { fixOptions: [option] as never })], []), null)
  expect([m!.fixCommand, m!.fixKind]).toEqual([null, null])
  expect(stage(m!, 'fix')).toEqual({ name: 'fix', state: 'not-yet', note: 'Planned: Block' })
})

test('an applied rule with fewer steps since marks tested done', () => {
  const events = [...tasks('before', 10, START, 'fail'), ...tasks('after', 10, RULE_AT, 'ok')]
  const [m] = MistakeStory.build(data([cause('loop', failed(events))], events, [rule(['loop'])]), null)
  expect(stage(m!, 'tested')).toEqual({ name: 'tested', state: 'done', when: '1 Dec 10:40', note: 'Tested the rule “Stop after two failures”. Fewer steps since the rule: 300 per 100 tasks in 10 tasks before, 0 in 10 since. It came after the rule. That does not show the rule caused it.' })
  expect(stage(m!, 'kept').state).toBe('not-yet')
})

test('an applied rule with too few tasks marks tested not-measured', () => {
  const events = [...tasks('before', 2, START, 'fail'), ...tasks('after', 2, RULE_AT, 'ok')]
  const [m] = MistakeStory.build(data([cause('loop', failed(events))], events, [rule(['loop'])]), null)
  expect(stage(m!, 'tested')).toMatchObject({ state: 'not-measured', note: 'Tested the rule “Stop after two failures”. Not measured: 2 tasks before the rule and 2 since, 10 needed on each side.' })
})

test('a rule for another kind leaves the mistake untested', () => {
  const events = [...tasks('before', 10, START, 'fail'), ...tasks('after', 10, RULE_AT, 'ok')]
  const [m] = MistakeStory.build(data([cause('tool_error', ['before0-0'])], events, [rule(['loop'])]), null)
  expect(stage(m!, 'tested').state).toBe('not-yet')
})

test('lost time missing stays null, never 0', () => {
  const gap = { id: 'gap-1', failure: 'Tests failed', occurrences: 3, tasksHit: 2, tokensSpent: null, advice: 'Run one test' } as unknown as HarnessGap
  const zero = cause('loop', [], { lostMs: 0, tokens: 0 })
  const missing = cause('rework', [], { lostMs: undefined as never, tokens: undefined as never })
  const out = MistakeStory.build(data([zero, missing], []), recorded([gap]))
  expect(out.map((m) => [m.id, m.lostMs, m.tokens]).sort()).toEqual([['gap-1', null, null], ['loop', null, null], ['rework', null, null]])
})

test('a gap alone takes why and fix from its advice and says nothing about sessions', () => {
  const gap = { id: 'gap-1', failure: 'Tests failed', occurrences: 3, tasksHit: 2, tokensSpent: 90, advice: 'Run one test' } as unknown as HarnessGap
  const [m] = MistakeStory.build(data([], []), recorded([gap]))
  expect(m).toMatchObject({ id: 'gap-1', title: 'Tests failed', tokens: 90, tasksHit: 2, sessions: null, fixCommand: null, source: 'recorded' })
  expect(stage(m!, 'seen')).toEqual({ name: 'seen', state: 'done', note: 'Seen 3 times in 2 tasks.' })
  expect(stage(m!, 'why')).toEqual({ name: 'why', state: 'done', note: 'Run one test' })
  expect(stage(m!, 'fix')).toEqual({ name: 'fix', state: 'done', note: 'Could help: Run one test' })
})

test('a recorded fix counts only when it was built from this mistake\'s steps', () => {
  const fix = (evidence: string[]): HarnessFix => ({ id: 'f', title: 'Guard', status: 'enforced', gap: 'guard', addedRound: null, evidence, observed: { seen: null, unseen: null } }) as unknown as HarnessFix
  const gap = { id: 'gap-1', failure: 'x', part: 'guard', occurrences: 1, tasksHit: 1, tokensSpent: null } as unknown as HarnessGap
  const events = [call('a', 't1', START)]
  const kept = (evidence: string[]) => MistakeStory.build(data([cause('loop', ['a'])], events), recorded([gap], [fix(evidence)])).map((m) => stage(m, 'kept').state)
  expect(kept(['other'])).toEqual(['not-yet', 'not-yet'])
  expect(kept(['a'])).toEqual(['done', 'not-yet'])
})

test('sample harness gives sample stages and source sample', () => {
  const sample = HarnessSample.data()
  const out = MistakeStory.build(makeReportFixture(), sample)
  expect(out.map((m) => m.id).sort()).toEqual(['g1', 'g2', 'g3', 'g4', 'g5'])
  expect(out.every((m) => m.source === 'sample' && m.sessions === null && m.lostMs === null && m.fixCommand === null)).toBe(true)
  const g1 = out.find((m) => m.id === 'g1')!
  expect(g1.tokens).toBe(182_000)
  expect(stage(g1, 'fix')).toEqual({ name: 'fix', state: 'done', when: '5 Dec 09:00', note: 'Built: Safe edit tool' })
  expect(stage(g1, 'tested')).toEqual({ name: 'tested', state: 'done', when: '5 Dec 09:00', note: 'Unseen tasks finished: 47%, range 43–51%, 12 tasks × 3 runs.' })
  expect(stage(g1, 'kept')).toEqual({ name: 'kept', state: 'done', when: '5 Dec 09:00', note: 'Kept: Safe edit tool' })
  const none = out.find((m) => m.id === 'g5')!
  expect(['fix', 'tested', 'kept'].map((n) => stage(none, n as StageName).state)).toEqual(['not-yet', 'not-yet', 'not-yet'])
})

test('a removed sample fix is not kept', () => {
  const sample = HarnessSample.data()
  const only = { ...sample, gaps: [sample.gaps[2]!], fixes: sample.fixes.filter((f) => f.id === 'read-first') }
  const [m] = MistakeStory.build(makeReportFixture(), only)
  expect(stage(m!, 'kept')).toEqual({ name: 'kept', state: 'not-yet', note: 'Hint: read before editing was removed in round 6: missed its predicted range twice' })
})

test('steps outside the shown window: tasks hit come from the whole log, else not measured', () => {
  const events = tasks('shown', 1, START, 'fail')
  const hit = (extra: Partial<FailureModeSummary>) => MistakeStory.build(data([cause('loop', ['old-1', 'old-2'], extra)], events), null)[0]!
  expect(hit({ tasksHit: 4 }).tasksHit).toBe(4)
  expect(stage(hit({ tasksHit: 4 }), 'seen')).toEqual({ name: 'seen', state: 'done', note: 'Flagged in 4 tasks.' })
  expect(hit({}).tasksHit).toBeNull()
  expect(stage(hit({}), 'seen')).toEqual({ name: 'seen', state: 'done', note: 'Flagged on 2 steps.' })
})

test('a cause with some steps outside the window does not claim its first occurrence', () => {
  const events = [call('a', 't1', START), call('b', 't2', START + 86_400_000)]
  const seen = (extra: Partial<FailureModeSummary>) => {
    const [m] = MistakeStory.build(data([cause('loop', ['old', 'a', 'b'], extra)], events), null)
    return { tasksHit: m!.tasksHit, ...stage(m!, 'seen') }
  }
  expect(seen({ tasksHit: 3 })).toEqual({ tasksHit: 3, name: 'seen', state: 'done', note: 'Flagged in 3 tasks. First seen in the shown window 1 Dec 09:00, last 2 Dec 09:00.' })
  expect(seen({})).toEqual({ tasksHit: null, name: 'seen', state: 'done', note: 'First seen in the shown window 1 Dec 09:00, last 2 Dec 09:00.' })
})

test('a rule of several kinds is judged on this mistake\'s kind alone', () => {
  // the tasks after the rule each sit idle for twenty minutes: an idle_wait finding, not a loop
  const idle = Array.from({ length: 10 }, (_, t) => [0, 20].map((min) => call(`idle${t}-${min}`, `idle${t}`, RULE_AT + (t * 60 + min) * 60_000, 'ok'))).flat()
  const events = [...tasks('before', 10, START - 86_400_000, 'fail'), ...idle]
  const [m] = MistakeStory.build(data([cause('loop', failed(events))], events, [rule(['loop', 'idle_wait'])]), null)
  expect(stage(m!, 'tested').note).toBe('Tested the rule “Stop after two failures”. Fewer steps since the rule: 300 per 100 tasks in 10 tasks before, 0 in 10 since. It came after the rule. That does not show the rule caused it.')
})

test('an applied rule with more steps since says so', () => {
  const events = [...tasks('before', 10, START, 'ok'), ...tasks('after', 10, RULE_AT, 'fail')]
  const [m] = MistakeStory.build(data([cause('loop', failed(events))], events, [rule(['loop'])]), null)
  expect(stage(m!, 'tested')).toMatchObject({ state: 'done', note: 'Tested the rule “Stop after two failures”. More steps since the rule: 0 per 100 tasks in 10 tasks before, 300 in 10 since. It came after the rule. That does not show the rule caused it.' })
})

test('a rule that cannot be counted is not measured', () => {
  // RuleEffect says this only for a rule with no kinds, which never matches a mistake: the answer is forced here
  const side = { findings: 0, tasks: 0 }
  const forced = spyOn(RuleEffect, 'of').mockImplementation((r) => ({ rule: r, before: side, after: side, verdict: 'unmeasured' }))
  try {
    const [m] = MistakeStory.build(data([cause('loop', ['a'])], [call('a', 't1', START)], [rule(['loop'])]), null)
    expect(stage(m!, 'tested')).toMatchObject({ state: 'not-measured', note: 'Tested the rule “Stop after two failures”. Not measured: Tracemill cannot count this one yet.' })
  } finally {
    forced.mockRestore()
  }
})

test('the tested note names the rule by its own words, with one full stop', () => {
  const events = tasks('before', 2, START, 'fail')
  const note = (text: string): string => stage(MistakeStory.build(data([cause('loop', failed(events))], events, [{ ...rule(['loop']), text }]), null)[0]!, 'tested').note
  expect(note('Read a file first.')).toStartWith('Tested the rule “Read a file first”. Not measured:')
  expect(note('Read a file first')).toStartWith('Tested the rule “Read a file first”. Not measured:')
})

test('a cause\'s tokens are not measured; a gap keeps its own figure', () => {
  const gap = { id: 'gap-1', failure: 'Tests failed', occurrences: 3, tasksHit: 2, tokensSpent: 940, advice: 'Run one test' } as unknown as HarnessGap
  const out = MistakeStory.build(data([cause('loop', ['a'], { tokens: 21_000 })], [call('a', 't1', START)]), recorded([gap]))
  expect(out.map((m) => [m.id, m.tokens])).toEqual([['loop', null], ['gap-1', 940]])
})

test('a gap goes under a cause only when that cause holds all its failed calls', () => {
  const events = [call('a', 't1', START), call('b', 't1', START + 1000), call('c', 't2', START + 2000)]
  const gap = (id: string, stepIds: string[]) => ({ id, failure: `failure ${id}`, occurrences: stepIds.length, tasksHit: 1, tokensSpent: null, advice: 'x', signature: 'failed|Bash|bun|test|', stepIds }) as unknown as HarnessGap
  const out = MistakeStory.build(data([cause('loop', ['a', 'b:err'])], events), recorded([gap('g-in', ['a', 'b']), gap('g-out', ['b', 'c'])]))
  expect(out.map((m) => [m.id, (m.gaps ?? []).map((g) => g.id)])).toEqual([['loop', ['g-in']], ['g-out', []]])
})
