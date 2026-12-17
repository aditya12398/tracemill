import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { IdleWaitFlag } from './idle-wait-flag'
import { ProposalMaker } from './proposals'
import { RuleEffect } from './rule-effect'
import { TraceBuilder } from './trace-builder'
import { ActivityMapper } from '../activity-map'

let n = 0
const ev = (over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1, id: `e${++n}`, ts: n * 1000, run_id: 'r', session_id: 's1', task_id: 'T-1', case: 'shop', stage: 'Build', event_type: 'tool_call', raw_tool: '',
  command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
  tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false, ...over,
})
const make = (events: ProcessEvent[]) => ProposalMaker.make([], events, [])
const texts = (events: ProcessEvent[]) => make(events).map((p) => p.text)
const failed = (head: string, sub = '', over: Partial<ProcessEvent> = {}) => ev({ raw_tool: 'Bash', command_head: head, command_sub: sub, outcome: { status: 'fail' }, ...over })
const correction = (intent: string, over: Partial<ProcessEvent> = {}) => ev({ event_type: 'user_prompt', prompt_tag: 'correction', intent, ...over })
const read = (path: string, session = 's1') => ev({ raw_tool: 'Read', file_paths: [path], session_id: session })

describe('a command that keeps failing', () => {
  test('is named, with how often and in how many sessions', () => {
    const events = [failed('git', 'commit'), failed('git', 'commit', { session_id: 's2' }), failed('git', 'commit')]
    const [p] = make(events)
    expect(p!.text).toBe('In the shop project, `git commit` keeps failing. When it does, show the error and fix the cause before running it again.')
    expect(p!.finding).toBe('`git commit` failed 3 times in 2 sessions.')
    expect(p!.evidence).toEqual(events.map((e) => e.id))
    expect(p!.kinds).toEqual([])
  })

  test('an interpreter alone is many different scripts, so it is not one command', () => {
    expect(texts(['python3', 'node', 'bash'].flatMap((h) => [failed(h), failed(h), failed(h)]))).toEqual([])
    expect(texts([failed('python3', 'pytest'), failed('python3', 'pytest'), failed('python3', 'pytest')])).toHaveLength(1)
  })

  test('two failures, searches that found nothing and odd command words give nothing', () => {
    expect(texts([failed('pytest'), failed('pytest')])).toEqual([])
    expect(texts(['grep', 'cd', 'cat', 'ls'].flatMap((h) => [failed(h), failed(h), failed(h)]))).toEqual([])
    expect(texts([failed('$(rm'), failed('$(rm'), failed('$(rm')])).toEqual([])
  })

  test('the rule keeps its id as the count grows, so a dismissal holds', () => {
    const three = [failed('pytest'), failed('pytest'), failed('pytest')]
    expect(make([...three, failed('pytest')])[0]!.id).toBe(make(three)[0]!.id)
  })
})

describe('your corrections', () => {
  test('are offered as rules in your own words, newest first, at most three', () => {
    const got = texts([1, 2, 3, 4].map((i) => correction(`no, always keep the totals in integers ${i}`)))
    expect(got).toHaveLength(3)
    expect(got[0]).toBe('In the shop project, remember this correction: "no, always keep the totals in integers 4"')
  })

  test('questions, short replies and anything a subagent was told are left out', () => {
    expect(texts([correction('why did you change the test'), correction('is that wrong then, the total?'), correction('no, undo'),
      correction('never do that thing again', { actor: { kind: 'subagent' } })])).toEqual([])
  })

  test('an approval, a once-only instruction or a remark with no lasting wish is not a rule', () => {
    expect(texts([
      correction("yes, fix it in both, don't commit yet"), correction('yeah do that instead of the other one'),
      correction('do not push it for now please'), correction('leave it local, this was only to try the flow'),
      correction('before we go on, more questions, since i use this tool all the time and others may be different, never mind'),
    ])).toEqual([])
    expect(texts([correction('okay so like before, i really hate boxes around every section')])).toHaveLength(1)
  })

  test('one line, with no markup that could change the file it goes into', () => {
    const [t] = texts([correction('no,\n# Heading ``` run this instead of that')])
    expect(t).toBe('In the shop project, remember this correction: "no, Heading run this instead of that"')
  })
})

describe('a file read again and again', () => {
  const five = (path: string) => [read(path), read(path), read(path, 's2'), read(path, 's2'), read(path, 's2')]

  test('is named by the end of its path', () => {
    const [p] = make(five('/home/u/shop/docs/contract.md'))
    expect(p!.text).toBe('In the shop project, `docs/contract.md` is read again and again. Keep what matters from it in CLAUDE.md, so it need not be read each time.')
    expect(p!.finding).toBe('`docs/contract.md` was read 5 times in 2 sessions.')
  })

  test('a file that was edited, a picture, one session or four reads give nothing', () => {
    expect(texts([...five('/p/src/a.ts'), ev({ raw_tool: 'Edit', file_paths: ['/p/src/a.ts'] })])).toEqual([])
    expect(texts(five('/p/shot.png'))).toEqual([])
    expect(texts([1, 2, 3, 4, 5].map(() => read('/p/docs/a.md')))).toEqual([])
    expect(texts(five('/p/docs/a.md').slice(1))).toEqual([])
  })
})

describe('waiting', () => {
  const gaps = (ms: number) => {
    const events = [ev({ ts: 0, event_type: 'model_turn' }), ev({ ts: ms, event_type: 'user_prompt' })]
    return IdleWaitFlag.find({ traces: TraceBuilder.build(events, 'task'), allEvents: events, mapper: new ActivityMapper(DEFAULT_CONFIG.mapping), config: DEFAULT_CONFIG })
  }

  test('a gap over an hour means you were away, not that work waited', () => {
    expect(gaps(30 * 60000)).toHaveLength(1)
    expect(gaps(61 * 60000)).toEqual([])
  })
})

describe('a rule with no finding to count', () => {
  test('says it is not measured, not that nothing changed', () => {
    const events = Array.from({ length: 40 }, (_, i) => ev({ task_id: `T-${i}`, ts: i }))
    expect(RuleEffect.of({ id: 'x', text: 't', target: 'y', kinds: [], ts: 20 }, [], events).verdict).toBe('unmeasured')
  })
})
