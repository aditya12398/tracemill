import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../hooks/process/event'
import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import { call } from '../mining/mining-test-data'
import { GuardReplay } from './guard-replay'

const rule: GuardRule = {
  v: 1,
  id: 'read-before-edit',
  title: 'Read a file before editing it',
  on: { tools: ['Edit', 'MultiEdit'] },
  condition: { kind: 'needs', before: { tools: ['Read', 'Write', 'Edit'] }, sameFile: true, since: 'session' },
  action: 'deny',
  message: 'Read this file first: an edit of a file that was not read usually fails.',
  fromMistakes: [],
}

function edit(id: string, path: string, status: ProcessEvent['outcome']['status'], task = 't1', agent?: string): ProcessEvent {
  const e = call({ id, tool: 'Edit', path, status, session: 's1' })
  return { ...e, task_id: task, ...(agent === undefined ? {} : { actor: { kind: 'agent', agent_id: agent } }) }
}

function read(id: string, path: string, agent?: string): ProcessEvent {
  const e = call({ id, tool: 'Read', path, session: 's1' })
  return { ...e, ...(agent === undefined ? {} : { actor: { kind: 'agent', agent_id: agent } }) }
}

describe('GuardReplay', () => {
  test('a hand-made session gives exactly the counts: 3 caught, 1 false alarm, 1 unknown', () => {
    const events = [
      edit('a1', 'src/a.ts', 'fail', 'task-1'),
      edit('a2', 'src/b.ts', 'fail', 'task-1'),
      edit('a3', 'src/c.ts', 'fail', 'task-1'),
      edit('a4', 'src/d.ts', 'ok', 'task-2'),
      edit('a5', 'src/e.ts', 'unknown', 'task-2'),
    ]
    const result = GuardReplay.run(rule, TraceBuilder.build(events, 'session'))
    expect(result.ruleId).toBe('read-before-edit')
    expect(result.calls).toBe(5)
    expect(result.fired).toBe(5)
    expect(result.caught).toBe(3)
    expect(result.falseAlarms).toBe(1)
    expect(result.unknown).toBe(1)
    expect(result.right).toBe(0.75)
    expect(result.rightLow).toBeCloseTo(0.3006, 3)
    expect(result.tasks).toBe(2)
    expect(result.caughtExamples).toEqual(['a1', 'a2', 'a3'])
    expect(result.falseExamples).toEqual(['a4'])
  })

  test('a read that worked before the edit stops the rule from firing', () => {
    const events = [read('r1', 'src/a.ts'), edit('a1', 'src/a.ts', 'ok')]
    const result = GuardReplay.run(rule, TraceBuilder.build(events, 'session'))
    expect(result.fired).toBe(0)
    expect(result.right).toBeNull()
    expect(result.rightLow).toBeNull()
  })

  test('agents in one session do not share history', () => {
    const events = [read('r1', 'src/a.ts', 'lead'), edit('a1', 'src/a.ts', 'ok', 't1', 'worker')]
    const result = GuardReplay.run(rule, TraceBuilder.build(events, 'session'))
    expect(result.fired).toBe(1)
    expect(result.falseAlarms).toBe(1)
    expect(result.falseExamples).toEqual(['a1'])
  })

  test('examples are capped at ten event ids', () => {
    const events = Array.from({ length: 15 }, (_, i) => edit(`x${i}`, `src/f${i}.ts`, 'fail'))
    const result = GuardReplay.run(rule, TraceBuilder.build(events, 'session'))
    expect(result.caught).toBe(15)
    expect(result.caughtExamples.length).toBe(10)
  })

  test('20,000 events replay in under 2 seconds', () => {
    const events: ProcessEvent[] = []
    for (let i = 0; i < 20_000; i++) {
      const session = `s${i % 50}`
      events.push({ ...call({ id: `p${i}`, tool: i % 3 === 0 ? 'Read' : 'Edit', path: `src/f${i % 7}.ts`, status: i % 4 === 0 ? 'fail' : 'ok', session }), task_id: 'task' })
    }
    const started = performance.now()
    GuardReplay.run(rule, TraceBuilder.build(events, 'session'))
    expect(performance.now() - started).toBeLessThan(2000)
  })
})
