import { expect, test } from 'bun:test'

import { ActivityMapper } from '../../hooks/process/activity-map'
import type { Ending } from '../../hooks/process/analysis/task-endings'
import type { Trace } from '../../hooks/process/analysis/trace-builder'
import { DEFAULT_CONFIG } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { Mulberry32 } from '../hotspots/mulberry32'
import { call, trace } from './mining-test-data'
import { OutcomeContrast } from './outcome-contrast'

const mapper = new ActivityMapper(DEFAULT_CONFIG.mapping)
const edit = (): ProcessEvent => call({ tool: 'Edit', path: 'src/a.ts' })
const read = (): ProcessEvent => call({ tool: 'Read', path: 'src/a.ts' })
const tests = (): ProcessEvent => call({ tool: 'Bash', head: 'bun', sub: 'test' })
const grep = (): ProcessEvent => call({ tool: 'Grep', path: 'src/a.ts' })

interface Task { id: string; ending: Ending; events: ProcessEvent[] }

/** traces and their endings, keyed by trace id as TaskEndings keys them */
function build(tasks: Task[]): { traces: Trace[]; endings: Map<string, Ending> } {
  return {
    traces: tasks.map((t) => trace(t.id, t.events)),
    endings: new Map(tasks.map((t): [string, Ending] => [t.id, t.ending])),
  }
}

function planted(bad: number, good: number): Task[] {
  return [
    ...Array.from({ length: bad }, (_, i): Task => ({ id: `bad-${i}`, ending: 'failing', events: [edit(), edit(), edit(), tests()] })),
    ...Array.from({ length: good }, (_, i): Task => ({ id: `good-${i}`, ending: 'committed', events: [read(), tests()] })),
  ]
}

test('contrast: a planted pattern is found and predictive', () => {
  const { traces, endings } = build(planted(12, 12))
  const found = OutcomeContrast.compare(traces, endings, mapper)
  const pair = found.find((p) => p.label === 'Edit code then directly Run tests')
  expect(pair).toBeDefined()
  expect(pair).toMatchObject({ badWith: 12, badTotal: 12, goodWith: 0, goodTotal: 12, predictive: true })
  expect(pair!.q).toBeLessThanOrEqual(0.05)
  const row = found.find((p) => p.label === 'Edit code 3 or more times in a row')
  expect(row).toMatchObject({ badWith: 12, goodWith: 0, predictive: true })
})

test('contrast: absence of a group is a pattern too', () => {
  const { traces, endings } = build(planted(12, 12))
  const found = OutcomeContrast.compare(traces, endings, mapper)
  expect(found.find((p) => p.label === 'no Read code')).toMatchObject({ badWith: 12, goodWith: 0, predictive: true })
})

test('contrast: repeats are merged, so no pattern pairs a group with itself', () => {
  const { traces, endings } = build(planted(12, 12))
  const found = OutcomeContrast.compare(traces, endings, mapper)
  expect(found.some((p) => p.label === 'Edit code then directly Edit code')).toBe(false)
})

test('contrast: patterns with Commit are left out', () => {
  const commit = (): ProcessEvent => call({ tool: 'Bash', head: 'git', sub: 'commit' })
  const tasks = planted(12, 12).map((t) => (t.ending === 'failing' ? { ...t, events: [...t.events, commit()] } : t))
  const { traces, endings } = build(tasks)
  expect(OutcomeContrast.compare(traces, endings, mapper).some((p) => p.label.includes('Commit'))).toBe(false)
})

test('contrast: fewer than 10 bad or 10 good tasks gives nothing', () => {
  const { traces, endings } = build(planted(9, 12))
  expect(OutcomeContrast.compare(traces, endings, mapper)).toEqual([])
})

test('contrast: tasks with no ending are left out', () => {
  const { traces, endings } = build(planted(12, 12))
  const none = trace('none-1', [edit(), tests()])
  endings.set('none-1', 'none')
  expect(OutcomeContrast.compare([...traces, none], endings, mapper).find((p) => p.label === 'Edit code then directly Run tests')).toMatchObject({ badTotal: 12, goodTotal: 12 })
})

test('contrast: shuffled endings give at most 2 predictive patterns, in 20 shuffles', () => {
  const rng = new Mulberry32(7)
  const pool = [read, edit, tests, grep]
  const tasks: Task[] = Array.from({ length: 24 }, (_, i): Task => {
    const len = 4 + Math.floor(rng.next() * 5)
    const events = Array.from({ length: len }, () => pool[Math.floor(rng.next() * pool.length)]())
    return { id: `task-${i}`, ending: i < 12 ? 'failing' : 'committed', events }
  })
  for (let seed = 1; seed <= 20; seed++) {
    const endings = tasks.map((t) => t.ending)
    const shuffle = new Mulberry32(seed)
    for (let i = endings.length - 1; i > 0; i--) {
      const j = Math.floor(shuffle.next() * (i + 1))
      ;[endings[i], endings[j]] = [endings[j], endings[i]]
    }
    const shuffled = new Map(tasks.map((t, i): [string, Ending] => [t.id, endings[i]]))
    const found = OutcomeContrast.compare(tasks.map((t) => trace(t.id, t.events)), shuffled, mapper)
    expect(found.filter((p) => p.predictive).length).toBeLessThanOrEqual(2)
  }
})
