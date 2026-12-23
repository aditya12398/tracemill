import { describe, expect, test } from 'bun:test'

import { GroupComparison } from '../../hooks/process/analysis/group-comparison'
import { TaskProfiler } from '../../hooks/process/analysis/task-profiler'
import { DemoData } from './demo-data'
import { DemoHistory } from './demo-history'

const demo = DemoHistory.build()
const profiles = TaskProfiler.of(demo.events, demo.config)
const rows = GroupComparison.of(profiles, { by: 'model' }, demo.config.thresholds.tooFew).rows

describe('DemoHistory', () => {
  test('is the same every time, and every event id and commit is its own', () => {
    expect(DemoHistory.build()).toEqual(demo)
    expect(new Set(demo.events.map((e) => e.id)).size).toBe(demo.events.length)
    const commits = demo.events.map((e) => e.commit_sha).filter((s) => s !== '')
    expect(new Set(commits).size).toBe(commits.length)
  })

  test('keeps every step of the small demo and adds to it, in order of time', () => {
    const ids = new Set(demo.events.map((e) => e.id))
    for (const e of DemoData.build().events) expect(ids.has(e.id)).toBe(true)
    const starts = Object.keys(demo.sessionNames).map((id) => demo.events.find((e) => e.session_id === id)!.ts)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    for (const s of new Set(demo.events.map((e) => e.session_id))) expect([demo.sessionNames[s], demo.sessionBranches[s]].every(Boolean)).toBe(true)
  })

  test('no two sessions run at the same time, and all fit in 30 days', () => {
    const spans = Object.keys(demo.sessionNames).map((id) => demo.events.filter((e) => e.session_id === id)).map((l) => [l[0]!.ts, l.at(-1)!.ts + (l.at(-1)!.duration_ms ?? 0)])
    for (let i = 1; i < spans.length; i++) expect(spans[i]![0]!).toBeGreaterThan(spans[i - 1]![1]!)
    expect(spans.at(-1)![1]! - spans[0]![0]!).toBeLessThan(30 * 86_400_000)
  })

  test('has two made-up models with 20 tasks or more each, over all work, on features and on bug fixes', () => {
    for (const type of ['all', 'feature', 'bugfix']) {
      const sides = rows.filter((r) => r.problem_class === type)
      expect(sides.map((r) => r.side).sort()).toEqual(['model-large', 'model-small'])
      for (const r of sides) expect([type, r.side, r.tasks >= 20]).toEqual([type, r.side, true])
    }
  })

  test('the two models are good at different work', () => {
    const best = (type: string) => rows.filter((r) => r.problem_class === type && r.fewest).map((r) => r.side)
    expect([best('feature'), best('bugfix')]).toEqual([['model-small'], ['model-large']])
  })

  test('names no real model: made-up results are never pinned on one', () => {
    expect(JSON.stringify(demo.events.map((e) => e.actor.model))).not.toMatch(/claude|gpt|gemini|qwen|sonnet|opus|haiku/i)
  })
})
