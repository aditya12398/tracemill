import { describe, expect, test } from 'bun:test'
import { task } from '../score/task-facts.fixture'
import { ScoreExtras } from './score-extras'

const rule = { id: 'r1', text: 'Read first.', target: 'CLAUDE.md', kinds: ['rework' as const], ts: 100 }

describe('ScoreExtras', () => {
  const tasks = [
    task({ taskId: 's/1', started: 10, outcome: 'committed' }),
    task({ taskId: 's/2', started: 200, outcome: 'corrected' }),
  ]

  test('names the tasks the scorer counts as not successful', () => {
    expect(ScoreExtras.of(tasks, [], () => 50).unsuccessful).toEqual(['s/2'])
  })

  test('scores the tasks started before a rule apart from those started after it, with the given scorer', () => {
    const out = ScoreExtras.of(tasks, [rule], (subset) => subset[0]!.taskId === 's/1' ? 88.4 : 89.9)
    expect(out.rules).toEqual([{ id: 'r1', before: { score: 88.4, tasks: 1 }, after: { score: 89.9, tasks: 1 } }])
  })

  test('a task that is not finished is in neither count', () => {
    const open = task({ taskId: 's/3', started: 300, finished: false, outcome: 'corrected' })
    const out = ScoreExtras.of([...tasks, open], [rule], () => 70)
    expect(out.unsuccessful).toEqual(['s/2'])
    expect(out.rules[0]!.after).toEqual({ score: 70, tasks: 1 })
    expect(ScoreExtras.of([open], [rule], () => 70).rules[0]!.after).toBeNull()
  })

  test('a side with no tasks has no score', () => {
    expect(ScoreExtras.of(tasks, [{ ...rule, ts: 5 }], () => 70).rules[0]!.before).toBeNull()
  })
})
