import { describe, expect, test } from 'bun:test'

import { GroupFormat } from './group-format'
import type { Comparison, GroupRow } from './group-comparison'

const HEADER = 'harness,model,problem_class,tasks,finished_tasks,finish_rate,loops_per_task,rework_per_task,detours_per_task,steps_to_finish'
const MD_HEADER = '| harness | model | problem_class | tasks | finished_tasks | finish_rate | loops_per_task | rework_per_task | detours_per_task | steps_to_finish |'
const MD_SEP = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'

function row(over: Partial<GroupRow> = {}): GroupRow {
  return {
    side: 'h1', harness: 'h1', model: 'm1', problem_class: 'bugfix',
    tasks: 10, finished_tasks: 3, finish_rate: 0.3, loops_per_task: 0.5, rework_per_task: 0.25,
    detours_per_task: 0.75, steps_to_finish: 4, too_few: false, loops_only: false, fewest: false, keys: [],
    ...over,
  }
}

function cmp(...rows: GroupRow[]): Comparison {
  return { sides: [...new Set(rows.map((r) => r.side))], choices: [], rows }
}

describe('markdown', () => {
  test('header, separator and one exact row, no trailing newline', () => {
    expect(GroupFormat.of(cmp(row()), 'harness', 'md')).toBe([
      MD_HEADER, MD_SEP, '| h1 | m1 | bugfix | 10 | 3 | 30% | 0.50 | 0.25 | 0.75 | 4 |',
    ].join('\n'))
  })

  test('too few reads too few in every figure', () => {
    const r = row({ tasks: 2, finished_tasks: 1, too_few: true, finish_rate: null, loops_per_task: null, rework_per_task: null, detours_per_task: null, steps_to_finish: null })
    expect(GroupFormat.of(cmp(r), 'model', 'md').split('\n')[2]).toBe('| h1 | m1 | bugfix | 2 | 1 | too few | too few | too few | too few | too few |')
  })

  test('null rework and steps read as a dash', () => {
    const r = row({ rework_per_task: null, steps_to_finish: null })
    expect(GroupFormat.of(cmp(r), 'model', 'md').split('\n')[2]).toBe('| h1 | m1 | bugfix | 10 | 3 | 30% | 0.50 | — | 0.75 | — |')
  })

  test('a loops-only row reads its detours with the note', () => {
    const r = row({ loops_only: true, rework_per_task: null, detours_per_task: 0.42 })
    expect(GroupFormat.of(cmp(r), 'model', 'md').split('\n')[2]).toBe('| h1 | m1 | bugfix | 10 | 3 | 30% | 0.50 | — | 0.42 (loops only) | 4 |')
  })

  test('the branch column comes first and every cell escapes pipes and newlines', () => {
    const r = row({ side: '=x|y', model: 'm\n1' })
    const line = GroupFormat.of(cmp(r), 'branch', 'md').split('\n')[2]
    expect(line).toBe('| =x\\|y | h1 | m 1 | bugfix | 10 | 3 | 30% | 0.50 | 0.25 | 0.75 | 4 |')
  })

  test('the label is applied to the side of a branch, run or group row', () => {
    const line = GroupFormat.of(cmp(row({ side: 'main' })), 'branch', 'md', (s) => `[${s}]`).split('\n')[2]
    expect(line.startsWith('| [main] | h1 |')).toBe(true)
  })
})

describe('csv', () => {
  test('header, one exact row and a trailing newline', () => {
    expect(GroupFormat.of(cmp(row()), 'harness', 'csv')).toBe(`${HEADER}\nh1,m1,bugfix,10,3,0.3,0.5,0.25,0.75,4\n`)
  })

  test('a branch row puts the side first under the dimension name', () => {
    expect(GroupFormat.of(cmp(row({ side: 'main' })), 'branch', 'csv')).toBe(`branch,${HEADER}\nmain,h1,m1,bugfix,10,3,0.3,0.5,0.25,0.75,4\n`)
  })

  test('too few, null and loops only', () => {
    const tooFew = row({ tasks: 2, finished_tasks: 1, too_few: true, finish_rate: null, loops_per_task: null, rework_per_task: null, detours_per_task: null, steps_to_finish: null })
    expect(GroupFormat.of(cmp(tooFew), 'model', 'csv').split('\n')[1]).toBe('h1,m1,bugfix,2,1,too few,too few,too few,too few,too few')
    const nulls = row({ rework_per_task: null, steps_to_finish: null })
    expect(GroupFormat.of(cmp(nulls), 'model', 'csv').split('\n')[1]).toBe('h1,m1,bugfix,10,3,0.3,0.5,,0.75,')
    const loops = row({ loops_only: true, rework_per_task: null, detours_per_task: 0.42 })
    expect(GroupFormat.of(cmp(loops), 'model', 'csv').split('\n')[1]).toBe('h1,m1,bugfix,10,3,0.3,0.5,,0.42,4')
  })

  test('numbers are rounded to 4 decimals', () => {
    const r = row({ finish_rate: 1 / 3, loops_per_task: 2 / 3 })
    expect(GroupFormat.of(cmp(r), 'model', 'csv').split('\n')[1]).toBe('h1,m1,bugfix,10,3,0.3333,0.6667,0.25,0.75,4')
  })

  test('cells go through the formula guard and quoting', () => {
    const r = row({ side: '=x,y', model: '+m' })
    expect(GroupFormat.of(cmp(r), 'branch', 'csv').split('\n')[1]).toBe(`"'=x,y",h1,'+m,bugfix,10,3,0.3,0.5,0.25,0.75,4`)
  })
})

describe('json', () => {
  test('an array of objects with exactly the keys, numbers rounded, trailing newline', () => {
    const text = GroupFormat.of(cmp(row({ finish_rate: 1 / 3 })), 'harness', 'json')
    expect(text.endsWith('\n')).toBe(true)
    expect(JSON.parse(text)).toEqual([{
      harness: 'h1', model: 'm1', problem_class: 'bugfix', tasks: 10, finished_tasks: 3, finish_rate: 0.3333,
      loops_per_task: 0.5, rework_per_task: 0.25, detours_per_task: 0.75, steps_to_finish: 4,
    }])
  })

  test('too few is text, null is null, and a run row keeps its dimension key first', () => {
    const tooFew = row({ side: 'r1', tasks: 2, finished_tasks: 1, too_few: true, finish_rate: null, loops_per_task: null, rework_per_task: null, detours_per_task: null, steps_to_finish: null })
    const [obj] = JSON.parse(GroupFormat.of(cmp(tooFew), 'run', 'json')) as Record<string, unknown>[]
    expect(Object.keys(obj!)).toEqual(['run', 'harness', 'model', 'problem_class', 'tasks', 'finished_tasks', 'finish_rate', 'loops_per_task', 'rework_per_task', 'detours_per_task', 'steps_to_finish'])
    expect(obj).toEqual({
      run: 'r1', harness: 'h1', model: 'm1', problem_class: 'bugfix', tasks: 2, finished_tasks: 1,
      finish_rate: 'too few', loops_per_task: 'too few', rework_per_task: 'too few', detours_per_task: 'too few', steps_to_finish: 'too few',
    })
    const nulls = row({ rework_per_task: null, steps_to_finish: null })
    const [n] = JSON.parse(GroupFormat.of(cmp(nulls), 'model', 'json')) as Record<string, unknown>[]
    expect(n!.rework_per_task).toBeNull()
    expect(n!.steps_to_finish).toBeNull()
  })
})
