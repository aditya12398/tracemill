import { describe, expect, test } from 'bun:test'

import { ConfigLoader } from '../config'
import { GroupComparison, type CompareQuery, type GroupRow } from './group-comparison'
import type { TaskProfile } from './task-profiler'

let n = 0
function p(over: Partial<TaskProfile> = {}): TaskProfile {
  n += 1
  return {
    key: `k${n}`, session_id: 's1', task_id: 'T', run_id: 'r1', case: 'c', started: n,
    harness: 'h1', model: 'm1', problem_class: 'bugfix', reason: '', request: '',
    finished: true, steps: 3, loops: 0, rework: 0, detours: 0, stagesRecorded: true,
    ...over,
  }
}

function rowOf(rows: GroupRow[], side: string, cls: string = 'all'): GroupRow {
  const found = rows.find((r) => r.side === side && r.problem_class === cls)
  if (!found) throw new Error(`no row ${side} ${cls}`)
  return found
}

describe('figures', () => {
  test('exact keys and values for two models over two classes', () => {
    const profiles = [
      p({ key: 'a', model: 'm1', problem_class: 'bugfix', finished: true, steps: 2, loops: 1, rework: 1, detours: 1 }),
      p({ key: 'b', model: 'm1', problem_class: 'bugfix', finished: false, steps: null }),
      p({ key: 'c', model: 'm2', problem_class: 'feature', finished: true, steps: 4, loops: 2, rework: 0, detours: 2 }),
      p({ key: 'd', model: 'm2', problem_class: 'feature', finished: true, steps: 6, loops: 0, rework: 3, detours: 3 }),
    ]
    const cmp = GroupComparison.of(profiles, { by: 'model' }, 1)
    expect(cmp.sides).toEqual(['m1', 'm2'])
    expect(cmp.choices).toEqual(['m1', 'm2'])
    expect(cmp.rows.map((r) => [r.side, r.problem_class, r.tasks, r.finished_tasks, r.finish_rate, r.loops_per_task, r.rework_per_task, r.detours_per_task, r.steps_to_finish]))
      .toEqual([
        ['m1', 'all', 2, 1, 0.5, 0.5, 0.5, 0.5, 2],
        ['m2', 'all', 2, 2, 1, 1, 1.5, 2.5, 5],
        ['m1', 'bugfix', 2, 1, 0.5, 0.5, 0.5, 0.5, 2],
        ['m2', 'feature', 2, 2, 1, 1, 1.5, 2.5, 5],
      ])
    expect(rowOf(cmp.rows, 'm1').keys).toEqual(['a', 'b'])
    expect(rowOf(cmp.rows, 'm2', 'feature').keys).toEqual(['c', 'd'])
    expect(rowOf(cmp.rows, 'm1').too_few).toBe(false)
    expect(rowOf(cmp.rows, 'm1').loops_only).toBe(false)
  })

  test('median of an odd and an even count of finished steps', () => {
    const odd = GroupComparison.of([p({ steps: 9 }), p({ steps: 1 }), p({ steps: 2 })], { by: 'model' }, 1)
    expect(rowOf(odd.rows, 'm1').steps_to_finish).toBe(2)
    const even = GroupComparison.of([p({ steps: 9 }), p({ steps: 1 }), p({ steps: 2 }), p({ steps: 10 })], { by: 'model' }, 1)
    expect(rowOf(even.rows, 'm1').steps_to_finish).toBe(5.5)
  })

  test('no finished task: steps null, other figures shown', () => {
    const cmp = GroupComparison.of([p({ finished: false, steps: null, loops: 1 }), p({ finished: false, steps: null })], { by: 'model' }, 1)
    const r = rowOf(cmp.rows, 'm1')
    expect([r.finish_rate, r.steps_to_finish, r.loops_per_task]).toEqual([0, null, 0.5])
  })
})

describe('too few', () => {
  test('a side under tooFew shows nulls, one at tooFew does not', () => {
    const four = [1, 2, 3, 4].map((i) => p({ model: 'four', finished: i < 3, steps: i < 3 ? 2 : null, loops: 1 }))
    const five = [1, 2, 3, 4, 5].map(() => p({ model: 'five' }))
    const cmp = GroupComparison.of([...four, ...five], { by: 'model' }, 5)
    const small = rowOf(cmp.rows, 'four')
    expect(small.too_few).toBe(true)
    expect([small.tasks, small.finished_tasks]).toEqual([4, 2])
    expect([small.finish_rate, small.loops_per_task, small.rework_per_task, small.detours_per_task, small.steps_to_finish])
      .toEqual([null, null, null, null, null])
    const big = rowOf(cmp.rows, 'five')
    expect(big.too_few).toBe(false)
    expect(big.finish_rate).toBe(1)
  })
})

describe('loops only', () => {
  test('an unstaged side has rework null and detours equal to loops, and nothing is fewest', () => {
    const profiles = [
      p({ model: 'plain', stagesRecorded: false, loops: 1, rework: 2, detours: 3 }),
      p({ model: 'plain', stagesRecorded: false, loops: 1, rework: 0, detours: 1 }),
      p({ model: 'staged', stagesRecorded: true, loops: 0, rework: 0, detours: 0 }),
      p({ model: 'staged', stagesRecorded: true, loops: 0, rework: 0, detours: 0 }),
    ]
    const cmp = GroupComparison.of(profiles, { by: 'model' }, 1)
    const plain = rowOf(cmp.rows, 'plain')
    expect(plain.loops_only).toBe(true)
    expect(plain.rework_per_task).toBeNull()
    expect(plain.detours_per_task).toBe(1)
    expect(rowOf(cmp.rows, 'staged').loops_only).toBe(false)
    expect(cmp.rows.every((r) => r.fewest === false)).toBe(true)
  })
})

describe('fewest', () => {
  test('a tie at the lowest detours per task marks every tied row', () => {
    const tie = [p({ model: 'a', detours: 1 }), p({ model: 'b', detours: 1 }), p({ model: 'c', detours: 2 })]
    const t = GroupComparison.of(tie, { by: 'model' }, 1)
    expect([rowOf(t.rows, 'a').fewest, rowOf(t.rows, 'b').fewest, rowOf(t.rows, 'c').fewest]).toEqual([true, true, false])
  })

  test('only one eligible row in a class gives no fewest', () => {
    const profiles = [
      p({ model: 'x', problem_class: 'bugfix', detours: 0 }),
      p({ model: 'x', problem_class: 'bugfix', detours: 0 }),
      p({ model: 'y', problem_class: 'bugfix', detours: 5 }),
    ]
    const cmp = GroupComparison.of(profiles, { by: 'model' }, 2)
    expect(rowOf(cmp.rows, 'y').too_few).toBe(true)
    expect(rowOf(cmp.rows, 'x', 'bugfix').fewest).toBe(false)
  })
})

describe('dimensions', () => {
  const profiles = [
    p({ session_id: 's1', run_id: 'r1', harness: 'claude', model: 'opus' }),
    p({ session_id: 's2', run_id: 'r2', harness: 'codex', model: 'sonnet' }),
  ]
  const branches = { s1: 'main', s2: 'feat' }
  const groups = { alpha: ['s1', 's2'], beta: ['s2'] }

  test('harness and run sides', () => {
    expect(GroupComparison.of(profiles, { by: 'harness' }, 1).sides).toEqual(['claude', 'codex'])
    expect(GroupComparison.of(profiles, { by: 'run' }, 1).choices).toEqual(['r1', 'r2'])
  })

  test('branch sides come from the branch map', () => {
    const cmp = GroupComparison.of(profiles, { by: 'branch', branches }, 1)
    expect(cmp.choices).toEqual(['feat', 'main'])
    expect(rowOf(cmp.rows, 'main').tasks).toBe(1)
  })

  test('a group side counts a session in every group it is in', () => {
    const cmp = GroupComparison.of(profiles, { by: 'group', groups }, 1)
    expect(cmp.choices).toEqual(['alpha', 'beta'])
    expect(rowOf(cmp.rows, 'alpha').tasks).toBe(2)
    expect(rowOf(cmp.rows, 'beta').tasks).toBe(1)
    expect(rowOf(cmp.rows, 'alpha').harness).toBe('mixed')
    expect(rowOf(cmp.rows, 'beta').harness).toBe('codex')
    expect(rowOf(cmp.rows, 'alpha').model).toBe('mixed')
    expect(rowOf(cmp.rows, 'alpha').keys.length).toBe(2)
  })

  test('choices skip empty values and are sorted', () => {
    const withEmpty = [...profiles, p({ model: '' })]
    expect(GroupComparison.choices(withEmpty, 'model', {})).toEqual(['opus', 'sonnet'])
  })

  test('a filter narrows the tasks before anything else', () => {
    const query: CompareQuery = { by: 'model', only: { dim: 'harness', value: 'claude' } }
    const cmp = GroupComparison.of(profiles, query, 1)
    expect(cmp.choices).toEqual(['opus'])
    expect(cmp.rows.filter((r) => r.problem_class === 'all').map((r) => [r.side, r.tasks])).toEqual([['opus', 1]])
  })

  test('sides keep the given order and drop repeats', () => {
    const cmp = GroupComparison.of(profiles, { by: 'model', sides: ['sonnet', 'opus', 'sonnet'] }, 1)
    expect(cmp.sides).toEqual(['sonnet', 'opus'])
  })
})

describe('errors and edges', () => {
  const profiles = [p({ harness: 'claude', model: 'opus' }), p({ harness: 'codex', model: 'sonnet' })]

  test('unknown side and unknown filter value name the choices', () => {
    expect(() => GroupComparison.of(profiles, { by: 'model', sides: ['nope'] }, 1)).toThrow('unknown model "nope"; choose from: opus, sonnet')
    expect(() => GroupComparison.of(profiles, { by: 'model', only: { dim: 'harness', value: 'gpt' } }, 1))
      .toThrow('unknown harness "gpt"; choose from: claude, codex')
  })

  test('no profiles give empty output', () => {
    expect(GroupComparison.of([], { by: 'model' }, 5)).toEqual({ sides: [], choices: [], rows: [] })
  })
})

describe('ConfigLoader too_few', () => {
  const tooFew = (thresholds: unknown) => ConfigLoader.merge({ thresholds }).thresholds.tooFew

  test('defaults to 5 and accepts only a whole number of at least 1', () => {
    expect(ConfigLoader.merge({}).thresholds.tooFew).toBe(5)
    expect(tooFew({ too_few: 10 })).toBe(10)
    expect(tooFew({ too_few: 0 })).toBe(5)
    expect(tooFew({ too_few: '7' })).toBe(5)
    expect(tooFew({ too_few: 2.5 })).toBe(5)
  })
})
