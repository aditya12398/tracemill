import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../config'
import type { Flag } from './flags'
import { ProposalMaker } from './proposals'

const CLAUDE = '~/.claude/CLAUDE.md'
const STALL = 'After 25 tool calls with no edit, commit or passing test, stop and say what you are looking for and what you will do next.'
const TEST_FIRST = 'When a test fails, fix the code first; change the test only after saying why the test is wrong.'
const HANDOFF = 'After a handoff or compaction, check the changed files, the branch and the last test result before changing anything.'

const flag = (over: Partial<Flag>): Flag => ({
  id: 'f',
  kind: 'drift',
  trace_id: 'T1',
  label: 'stall',
  evidence: ['e1', 'e2'],
  at: 0,
  measure: 25,
  unit: 'count',
  ...over,
})

const make = (flags: Flag[]) => ProposalMaker.make(flags, [], [], DEFAULT_CONFIG)
const byText = (flags: Flag[], text: string) => make(flags).find((p) => p.text === text)

describe('guardrail drafts', () => {
  test('stall: offered at 2 tasks with the configured stallCalls, not at 1', () => {
    const two = [flag({ id: 'a', trace_id: 'T1' }), flag({ id: 'b', trace_id: 'T2' })]
    const p = byText(two, STALL)
    expect(p).toBeDefined()
    expect(p!.finding).toBe('2 tasks went that long with no progress.')
    expect(p!.target).toBe(CLAUDE)
    expect(p!.kinds).toEqual(['drift'])
    expect(p!.flagIds).toEqual(['a', 'b'])
    expect(byText([flag({ id: 'a' }), flag({ id: 'b' })], STALL)).toBeUndefined()
  })

  test('stall: the number of calls in the text follows config.thresholds.stallCalls', () => {
    const config = { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, stallCalls: 12 } }
    const flags = [flag({ id: 'a', trace_id: 'T1' }), flag({ id: 'b', trace_id: 'T2' })]
    const texts = ProposalMaker.make(flags, [], [], config).map((p) => p.text)
    expect(texts).toContain(STALL.replace('25', '12'))
  })

  test('test_first: offered at 2 tasks, not at 1', () => {
    const two = [flag({ id: 'a', trace_id: 'T1', label: 'test_first' }), flag({ id: 'b', trace_id: 'T2', label: 'test_first' })]
    const p = byText(two, TEST_FIRST)
    expect(p).toBeDefined()
    expect(p!.finding).toBe('2 tasks changed a test right after it failed.')
    expect(p!.kinds).toEqual(['drift'])
    expect(byText([flag({ id: 'a', label: 'test_first' }), flag({ id: 'b', label: 'test_first' })], TEST_FIRST)).toBeUndefined()
  })

  test('handoff_gap: offered at 2 tasks across labels, not at 1', () => {
    const two = [
      flag({ id: 'a', kind: 'handoff_gap', trace_id: 's1/T1', label: 'failed' }),
      flag({ id: 'b', kind: 'handoff_gap', trace_id: 's1/T2', label: 'corrected+reread' }),
    ]
    const p = byText(two, HANDOFF)
    expect(p).toBeDefined()
    expect(p!.finding).toBe('2 tasks had trouble just after a handoff.')
    expect(p!.kinds).toEqual(['handoff_gap'])
    expect(p!.flagIds).toEqual(['a', 'b'])
    const one = [flag({ id: 'a', kind: 'handoff_gap', trace_id: 's1/T1' }), flag({ id: 'b', kind: 'handoff_gap', trace_id: 's1/T1', label: 'failed' })]
    expect(byText(one, HANDOFF)).toBeUndefined()
  })

  test('a dismissed guardrail stays dismissed', () => {
    const flags = [flag({ id: 'a', trace_id: 'T1' }), flag({ id: 'b', trace_id: 'T2' })]
    const open = make(flags).find((p) => p.text === STALL)!
    const again = ProposalMaker.make(flags, [], [open.id], DEFAULT_CONFIG).find((p) => p.text === STALL)!
    expect(again.status).toBe('dismissed')
  })
})
