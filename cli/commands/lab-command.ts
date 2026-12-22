import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { RunLedger } from '../harness/run-ledger'
import { BunProcessRunner } from '../lab/bun-process-runner'
import { JsonLinesUsageReader } from '../lab/json-lines-usage-reader'
import { LabPlanReader } from '../lab/lab-plan-reader'
import { LabReport } from '../lab/lab-report'
import { LabRunner } from '../lab/lab-runner'
import { TaskSeals } from '../lab/task-seals'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: lab run <plan.json> [--max-runs N] [--minutes N] [--sealed] | lab report <plan.json> [--open-sealed]'
const MINUTE_MS = 60000

/** lab run and lab report: the runs of a plan, kept in a ledger next to the plan */
export class LabCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const sealed = args.includes('--sealed')
    const openSealed = args.includes('--open-sealed')
    const a = new CliArgs(args.filter((x) => x !== '--sealed' && x !== '--open-sealed'))
    const [sub, planPath] = a.positional
    if ((sub !== 'run' && sub !== 'report') || planPath === undefined) {
      env.err(USAGE)
      return 2
    }
    const text = await env.files.read(planPath)
    if (text === null) {
      env.err(`cannot read plan: ${planPath}`)
      return 2
    }
    let plan
    try {
      plan = LabPlanReader.read(text, dirname(planPath))
    } catch (e) {
      env.err((e as Error).message)
      return 2
    }
    const ledger = new RunLedger(env.files, join(dirname(planPath), `${plan.name}.runs.jsonl`))
    if (sub === 'report') {
      env.out(LabReport.text(plan, (await ledger.read()).runs, openSealed))
      return 0
    }
    const maxRaw = a.flag('--max-runs')
    const minutesRaw = a.flag('--minutes')
    if (maxRaw !== undefined && (!/^\d+$/.test(maxRaw) || Number(maxRaw) < 1)) {
      env.err('--max-runs must be a whole number of at least 1')
      return 2
    }
    if (minutesRaw !== undefined && !(Number(minutesRaw) > 0 && Number.isFinite(Number(minutesRaw)))) {
      env.err('--minutes must be a number above 0')
      return 2
    }
    const maxRuns = maxRaw === undefined ? undefined : Number(maxRaw)
    const stopAt = minutesRaw === undefined ? undefined : env.now() + Number(minutesRaw) * MINUTE_MS
    // away from the plan, so no path upwards from a copy leads to the tasks, their tests or the list of runs
    const workRoot = await mkdtemp(join(tmpdir(), 'tracemill-lab-'))
    const lab = new LabRunner({
      ledger,
      seals: new TaskSeals(env.files, join(dirname(planPath), `${plan.name}.tasks.json`)),
      runner: new BunProcessRunner(),
      usage: new JsonLinesUsageReader(),
      workRoot,
      now: env.now,
      log: env.out,
    })
    try {
      const r = await lab.run(plan, { maxRuns, stopAt, sealed })
      env.out(`done ${r.done}, skipped ${r.skipped}, broken ${r.broken}, left ${r.left}`)
      if (r.stopped) return 1
    } finally {
      await rm(workRoot, { recursive: true, force: true })
    }
    return 0
  }
}
