import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { RunLedger } from '../harness/run-ledger'
import type { RunRecord } from '../harness/run-record'
import { Mulberry32 } from '../hotspots/mulberry32'
import { JsonLinesUsageReader } from './json-lines-usage-reader'
import type { LabPlan } from './lab-plan'
import { LabReport } from './lab-report'
import { LabRunner } from './lab-runner'
import { TaskSeals } from './task-seals'
import { LabSchedule } from './lab-schedule'
import type { ProcessOptions, ProcessResult, ProcessRunner } from './process-runner'

let base = ''

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'lab-report-'))
  mkdirSync(join(base, 'src'))
  writeFileSync(join(base, 'src', 'test.ts'), 'x')
})

afterAll(() => {
  rmSync(base, { recursive: true, force: true })
})

const plan = (tasks: number, repeats: number): LabPlan => ({
  v: 1, name: 'demo', seed: 5, repeats, timeoutMs: 60000, checkTimeoutMs: 30000,
  tasks: Array.from({ length: tasks }, (_, i) => ({ id: `t${String(i).padStart(2, '0')}`, set: i % 4 === 0 ? 'check' : 'learn', dir: join(base, 'src'), prompt: 'fix', check: ['check'], protect: [] })),
  harnesses: [
    { id: 'bare', model: 'm1', command: ['agent', 'bare'], env: {} },
    { id: 'h', model: 'm1', command: ['agent', 'h'], env: {} },
  ],
})

/** an agent that passes with the chance of its harness; the check reads the outcome of the copy it runs in */
async function simulate(p: LabPlan, chance: { bare: number; h: number }): Promise<RunLedger> {
  const ledger = new RunLedger(new MemoryFileStore(), '/ledger/demo.runs.jsonl')
  const rng = new Mulberry32(11)
  const outcome = new Map<string, boolean>()
  const runner: ProcessRunner = {
    async run(argv: string[], o: ProcessOptions): Promise<ProcessResult> {
      const result = (code: number): ProcessResult => ({ code, timedOut: false, stdout: '', durationMs: 1 })
      if (argv[0] === 'agent') {
        outcome.set(o.cwd, rng.next() < chance[argv[1] as 'bare' | 'h'])
        return result(0)
      }
      return result(outcome.get(o.cwd) ? 0 : 1)
    },
  }
  let clock = 1
  await new LabRunner({ seals: new TaskSeals(new MemoryFileStore(), '/seals.json'), ledger, runner, usage: new JsonLinesUsageReader(), workRoot: join(base, 'work'), now: () => clock++, log: () => {} }).run(p)
  return ledger
}

describe('LabReport', () => {
  test('with no runs the report says no numbers yet and the count of runs', () => {
    const text = LabReport.text(plan(2, 1), [])
    expect(text).toContain('no numbers yet')
    expect(text).toContain('Runs: 0 of 4.')
  })

  test('a harness 30 points better on 40 tasks x 3 repeats is reported as better than bare', async () => {
    const p = plan(40, 3)
    const { runs } = await (await simulate(p, { bare: 0.4, h: 0.7 })).read()
    const text = LabReport.text(p, runs)
    expect(text).toContain('better than bare on these tasks')
    expect(text).toContain('Runs: 240 of 240.')
  })

  /** records of two harnesses on `tasks` tasks x 3, without a runner */
  function records(p: LabPlan, chance: { bare: number; h: number }, seed: number): RunRecord[] {
    const rng = new Mulberry32(seed)
    return LabSchedule.jobs(p).map((j, i) => ({
      v: 1, id: j.id, at: i, harnessId: j.harness.id, model: j.harness.model, taskId: j.task.id, set: j.task.set, repeat: j.repeat,
      passed: rng.next() < chance[j.harness.id as 'bare' | 'h'], tokens: 1, durationMs: 1, mistakes: [], codeSteps: 0, modelSteps: 1,
    }))
  }

  test('two equal harnesses get a false verdict in at most 10 of 100 experiments (a 95% range allows about 5)', () => {
    const p = plan(40, 3)
    let wrong = 0
    for (let seed = 1; seed <= 100; seed++) if (!LabReport.text(p, records(p, { bare: 0.5, h: 0.5 }, seed)).includes('no difference shown yet')) wrong++
    expect(wrong).toBeLessThanOrEqual(10)
  })

  test('under 20 tasks there is no verdict, whatever the numbers', () => {
    const p = plan(8, 3)
    const text = LabReport.text(p, records(p, { bare: 0, h: 1 }, 1))
    expect(text).toContain('too few tasks to say')
    expect(text).not.toContain('better than')
  })

  test('runs of a task that was changed since are left out and counted', () => {
    const p = plan(20, 1)
    const old = records(p, { bare: 0, h: 1 }, 1)
    const changed: LabPlan = { ...p, tasks: p.tasks.map((t) => ({ ...t, prompt: 'another prompt' })) }
    const text = LabReport.text(changed, old)
    expect(text).toContain('no numbers yet')
    expect(text).toContain('Runs: 0 of 40.')
    expect(text).toContain('40 runs of an older version of the plan are left out.')
  })

  test('sealed tasks stay closed: a report without them says so and shows none of their numbers', () => {
    const p = plan(40, 1)
    const half: LabPlan = { ...p, tasks: p.tasks.map((t, i) => ({ ...t, set: i < 20 ? 'check' : 'sealed' })) }
    const runs = records(half, { bare: 0, h: 1 }, 1).map((r) => (r.set === 'sealed' ? { ...r, passed: r.harnessId === 'bare' } : r))
    const closed = LabReport.text(half, runs)
    expect(closed).toContain('h over bare: +100 points')
    expect(closed).toContain('Sealed tasks: 20, not opened.')
    expect(LabReport.text(half, runs, true)).toContain('h over bare, sealed tasks: -100 points')
  })

  test('a task that became sealed later is closed too, with the runs it had before', () => {
    const p = plan(20, 1)
    const runs = records(p, { bare: 0, h: 1 }, 1)
    const now: LabPlan = { ...p, tasks: p.tasks.map((t) => ({ ...t, set: 'sealed' })) }
    const text = LabReport.text(now, runs)
    expect(text).toContain('no numbers yet')
    expect(text).not.toContain('points')
  })

  test('every share comes with its number of tasks and runs', () => {
    const p = plan(1, 1)
    expect(LabReport.text(p, records(p, { bare: 0, h: 1 }, 1))).toContain('h: finished 100% (range 100% to 100%, 1 task, 1 run)')
  })
})
