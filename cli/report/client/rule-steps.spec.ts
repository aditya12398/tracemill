import { expect, test } from 'bun:test'

import type { AppliedRule } from '../../../hooks/process/analysis/rule-effect'
import type { ProcessEvent } from '../../../hooks/process/event'
import { RuleSteps } from './rule-steps'

const AT = Date.UTC(2026, 11, 10)
const rule: AppliedRule = { id: 'r', text: 'x', target: 'CLAUDE.md', kinds: ['loop'], ts: AT }
/** `n` one-call tasks on one side of the rule */
const calls = (side: 'before' | 'after', n: number): ProcessEvent[] => Array.from({ length: n }, (_, i) => ({
  v: 1, id: `${side}-${i}`, run_id: 'r', session_id: 's', task_id: `${side}-${i}`, case: 'c', stage: 'Test', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test',
  file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'fail' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 1000, commit_sha: '', source: 'live', approximate: false,
  ts: AT + (side === 'before' ? -1 : 1) * (i + 1) * 60_000,
}) as unknown as ProcessEvent)
const events = [...calls('before', 10), ...calls('after', 10)]

test('counts the flagged steps on each side, a call and its logged error once', () => {
  const effect = RuleSteps.of(rule, { id: 'loop', stepIds: ['before-0', 'before-0:err', 'before-1:err', 'after-0'] }, events)
  expect(effect).toMatchObject({ before: { findings: 2, tasks: 10 }, after: { findings: 1, tasks: 10 }, verdict: 'fewer' })
})

test('under 10 tasks on a side there is no verdict', () => {
  expect(RuleSteps.of(rule, { id: 'loop', stepIds: ['before-0'] }, [...calls('before', 9), ...calls('after', 10)]).verdict).toBe('few')
})

test('a rule that aims elsewhere, or data that does not say which steps, is not measured', () => {
  expect(RuleSteps.of(rule, { id: 'rework', stepIds: ['before-0'] }, events).verdict).toBe('unmeasured')
  expect(RuleSteps.of(rule, { id: 'loop' }, events).verdict).toBe('unmeasured')
})
