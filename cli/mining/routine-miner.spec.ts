import { expect, test } from 'bun:test'

import { RoutineMiner } from './routine-miner'
import { call, trace } from './mining-test-data'

/** the planted routine: read a .ts file, edit it, run the tests */
function planted(tokens = 0): ReturnType<typeof call>[] {
  return [call({ tool: 'Read', path: 'src/a.ts', tokens }), call({ tool: 'Edit', path: 'src/a.ts' }), call({ tool: 'Bash', head: 'bun', sub: 'test' })]
}

/** noise that is unique to one task, so it never repeats */
function noise(i: number): ReturnType<typeof call> {
  return call({ tool: 'Glob', path: `n${i}.x${i}` })
}

test('routine: a routine planted in 4 tasks among noise is found once, its parts are not listed', () => {
  const tasks = [1, 2, 3, 4].map((i) => trace(`task-${i}`, [noise(i), ...planted(), noise(i + 100)]))
  const quiet = [5, 6].map((i) => trace(`task-${i}`, [noise(i)]))
  const found = RoutineMiner.mine([...tasks, ...quiet])
  expect(found.length).toBe(1)
  expect(found[0]).toEqual({
    steps: ['Read|||ts', 'Edit|||ts', 'Bash|bun|test|'],
    label: 'Read .ts, Edit .ts, bun test',
    tasksHit: 4,
    occurrences: 4,
    tokensPerRun: 0,
    evidence: tasks.map((t) => t.events[1].id),
  })
})

test('routine: repeated reads are not a routine', () => {
  const tasks = [1, 2, 3, 4].map((i) => trace(`task-${i}`, [call({ tool: 'Read', path: 'a.ts' }), call({ tool: 'Read', path: 'b.ts' }), call({ tool: 'Read', path: 'c.ts' })]))
  expect(RoutineMiner.mine(tasks)).toEqual([])
})

test('routine: a failed call breaks the run', () => {
  const tasks = [1, 2, 3, 4].map((i) => trace(`task-${i}`, [call({ tool: 'Read', path: 'a.ts' }), call({ tool: 'Edit', path: 'a.ts', status: 'fail' }), call({ tool: 'Bash', head: 'bun', sub: 'test' })]))
  expect(RoutineMiner.mine(tasks)).toEqual([])
})

test('routine: tokensPerRun is the median tokens per occurrence', () => {
  const tasks = [100, 200, 600].map((tokens, i) => trace(`task-${i}`, planted(tokens)))
  const found = RoutineMiner.mine(tasks)
  expect(found.length).toBe(1)
  expect(found[0].tokensPerRun).toBe(200)
})

test('routine: 20,000 events mine under 2 seconds', () => {
  const traces = Array.from({ length: 200 }, (_, i) => trace(`task-${i}`, [...Array.from({ length: 50 }, (_v, k) => noise(i * 100 + k)), ...planted(), ...planted()]))
  const started = performance.now()
  RoutineMiner.mine(traces)
  expect(performance.now() - started).toBeLessThan(2000)
})

test('routine: looking around is not a routine, whatever the order', () => {
  const look = () => [call({ tool: 'Bash', head: 'cat' }), call({ tool: 'Bash', head: 'grep' }), call({ tool: 'Bash', head: 'python3' }), call({ tool: 'mcp__maps__find_place' }), call({ tool: 'Bash', head: 'bun', sub: 'test' })]
  expect(RoutineMiner.mine([1, 2, 3, 4].map((i) => trace(`task-${i}`, look())))).toEqual([])
})

test('routine: the same step several times in a row is one step', () => {
  const run = (n: number) => [...Array.from({ length: n }, () => call({ tool: 'Edit', path: 'a.ts', tokens: 10 })), call({ tool: 'Bash', head: 'bun', sub: 'test' }), call({ tool: 'Bash', head: 'git', sub: 'commit' })]
  const found = RoutineMiner.mine([1, 2, 5].map((n) => trace(`task-${n}`, run(n))))
  expect(found.map((r) => [r.label, r.tasksHit, r.tokensPerRun])).toEqual([['Edit .ts, bun test, git commit', 3, 20]])
})
