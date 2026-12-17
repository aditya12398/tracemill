import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../event'
import type { Flag } from './flags'
import { RuleEffect, type AppliedRule } from './rule-effect'

const at = (task: number, ts: number): ProcessEvent => ({ id: `e${task}`, ts, session_id: 's', task_id: `T${task}` }) as ProcessEvent
const loop = (task: number): Flag => ({ id: `f${task}`, kind: 'loop', trace_id: `s/T${task}`, label: 'x', evidence: [`e${task}`] }) as Flag
const rule: AppliedRule = { id: 'r', text: 'Stop.', target: '~/.claude/CLAUDE.md', kinds: ['loop'], ts: 1000 }
const tasks = (from: number, n: number, ts: number) => Array.from({ length: n }, (_, i) => at(from + i, ts + i))

describe('what a rule changed', () => {
  test('counts findings of its kind per task, before and after it was applied', () => {
    const events = [...tasks(0, 20, 0), ...tasks(100, 10, 2000)]
    const e = RuleEffect.of(rule, [loop(0), loop(1), loop(2), loop(3), loop(100), { ...loop(101), kind: 'rework' }], events)
    expect(e.before).toEqual({ findings: 4, tasks: 20 })
    expect(e.after).toEqual({ findings: 1, tasks: 10 })
    expect(e.verdict).toBe('fewer')
  })

  test('judges nothing with under 10 tasks on either side', () => {
    expect(RuleEffect.of(rule, [], [...tasks(0, 20, 0), ...tasks(100, 9, 2000)]).verdict).toBe('few')
    expect(RuleEffect.of(rule, [], [...tasks(0, 9, 0), ...tasks(100, 20, 2000)]).verdict).toBe('few')
  })

  test('says more, and no change, as readily as fewer', () => {
    const events = [...tasks(0, 10, 0), ...tasks(100, 10, 2000)]
    expect(RuleEffect.of(rule, [loop(100)], events).verdict).toBe('more')
    expect(RuleEffect.of(rule, [loop(0), loop(100)], events).verdict).toBe('same')
  })

  test('reads a saved list, leaving out what it cannot understand', () => {
    expect(RuleEffect.parse(JSON.stringify([rule, { id: 'x' }, 3]))).toEqual([rule])
    expect(RuleEffect.parse('{}')).toEqual([])
    expect(RuleEffect.parse(null)).toEqual([])
    expect(RuleEffect.parse('not json')).toBeNull()
  })
})
