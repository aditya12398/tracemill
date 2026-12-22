import { describe, expect, test } from 'bun:test'

import type { LabPlan } from './lab-plan'
import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import { LabSchedule } from './lab-schedule'

const plan = (over: Partial<LabPlan> = {}): LabPlan => ({
  v: 1, name: 'demo', seed: 7, repeats: 3, timeoutMs: 60000, checkTimeoutMs: 30000,
  tasks: ['a', 'b', 'c', 'd'].map((id) => ({ id, set: 'learn', dir: '/src', prompt: `prompt ${id}`, check: ['bun', 'test'], protect: [] })),
  harnesses: [
    { id: 'bare', model: 'm1', command: ['agent', '{prompt}'], env: {} },
    { id: 'h', model: 'm1', command: ['agent', '{prompt}'], env: {} },
  ],
  ...over,
})

describe('LabSchedule', () => {
  test('every task, harness and repeat gives one job with a unique id in the form harness~task~repeat~hash', () => {
    const jobs = LabSchedule.jobs(plan())
    expect(jobs).toHaveLength(4 * 2 * 3)
    expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length)
    for (const j of jobs) expect(j.id).toMatch(/^(bare|h)~[a-d]~[1-3]~[0-9a-f]{8}$/)
  })

  test('repeats come in order: all of repeat 1 before repeat 2', () => {
    const jobs = LabSchedule.jobs(plan())
    const repeats = jobs.map((j) => j.repeat)
    expect(repeats).toEqual([...repeats].sort((a, b) => a - b))
  })

  test('the same plan and seed give the same order', () => {
    expect(LabSchedule.jobs(plan()).map((j) => j.id)).toEqual(LabSchedule.jobs(plan()).map((j) => j.id))
  })

  test('a changed prompt gives new ids for that task only', () => {
    const before = LabSchedule.jobs(plan())
    const changed = plan({ tasks: plan().tasks.map((t) => (t.id === 'a' ? { ...t, prompt: 'new words' } : t)) })
    const after = LabSchedule.jobs(changed)
    const idsOf = (jobs: typeof before, task: string) => jobs.filter((j) => j.task.id === task).map((j) => j.id)
    expect(idsOf(after, 'a')).toEqual(idsOf(after, 'a').filter((id) => !idsOf(before, 'a').includes(id)))
    expect(idsOf(after, 'b')).toEqual(idsOf(before, 'b'))
  })

  test('the two harnesses of a task and repeat are next to each other, so any prefix has at most one unfinished pair', () => {
    const jobs = LabSchedule.jobs(plan())
    for (let cut = 0; cut <= jobs.length; cut++) {
      const counts = new Map<string, number>()
      for (const j of jobs.slice(0, cut)) {
        const key = `${j.repeat}|${j.task.id}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      const unfinished = [...counts.values()].filter((n) => n === 1).length
      expect(unfinished).toBeLessThanOrEqual(1)
    }
  })

  test('a guard gives new ids for its own harness only', () => {
    const guard: GuardRule = { v: 1, id: 'read-first', title: 't', on: { tools: ['Edit'] }, condition: { kind: 'repeat', times: 2 }, action: 'hint', message: 'm', fromMistakes: [] }
    const idsOf = (p: LabPlan, harness: string): string[] => LabSchedule.jobs(p).filter((j) => j.harness.id === harness).map((j) => j.id).sort()
    const withGuard = plan({ harnesses: plan().harnesses.map((h) => (h.id === 'h' ? { ...h, guard } : h)) })
    expect(idsOf(withGuard, 'bare')).toEqual(idsOf(plan(), 'bare'))
    expect(idsOf(withGuard, 'h').some((id) => idsOf(plan(), 'h').includes(id))).toBe(false)
  })
})
