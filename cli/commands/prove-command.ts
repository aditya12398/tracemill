import { dirname, join } from 'node:path'

import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import { GuardProposer } from '../guards/guard-proposer'
import { PairedOutcome } from '../harness/paired-outcome'
import { RunLedger } from '../harness/run-ledger'
import type { LabHarness, LabPlan } from '../lab/lab-plan'
import { LabPlanReader } from '../lab/lab-plan-reader'
import { LabSchedule } from '../lab/lab-schedule'
import { MistakeMiner } from '../mining/mistake-miner'
import { ProofBook, type ProofVerdict } from '../proof/proof-book'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: prove <case> <guard> --plan <plan.json> [--root <eventsRoot>]'

/** two digits, never in the 1e-5 form */
const share = (x: number): string => (x < 0.0001 ? 'under 0.01%' : `${Number((x * 100).toPrecision(2))}%`)

/** tests a guard on tasks with and without it: a plan with one setup is made ready, a finished one gives the verdict */
export class ProveCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [name, id] = a.positional
    const path = a.flag('--plan')
    if (name === undefined || id === undefined || path === undefined || a.positional.length !== 2) {
      env.err(USAGE)
      return 2
    }
    const text = await env.files.read(path)
    if (text === null) {
      env.err(`cannot read plan: ${path}`)
      return 2
    }
    let plan: LabPlan
    try {
      plan = LabPlanReader.read(text, dirname(path))
    } catch (e) {
      env.err((e as Error).message)
      return 2
    }
    const rule = await ProveCommand.rule(name, id, env)
    if (rule === null) {
      env.err(`No guard called ${id} fits what the logs of ${name} show. Run guards ${name} for the list.`)
      return 1
    }
    if (rule.action === 'ask') {
      env.err(`${id} asks you, and in a test there is nobody there to answer. It stays your choice: guards ${name} --on ${id}.`)
      return 1
    }
    const book = new ProofBook(env.files, env.pipelineDir, name, env.now)
    const done = await book.verdict(rule)
    if (done !== null) return ProveCommand.say(done, name, id, env)
    try {
      const tasks = plan.tasks.filter((t) => t.set === 'check').length
      const needed = await book.winsNeeded()
      if (tasks < needed) {
        env.err(`This test needs at least ${needed} tasks with "set": "check", and the plan has ${tasks}. With fewer, no result could prove anything.`)
        return 1
      }
      if (plan.harnesses.length === 1 && plan.harnesses[0]!.guard === undefined) return await ProveCommand.ready(text, plan, rule, name, path, env)
      return await ProveCommand.decide(plan, rule, book, name, path, env)
    } catch (e) {
      env.err(`No verdict: ${(e as Error).message}.`)
      return 1
    }
  }

  private static async rule(name: string, id: string, env: CliEnv): Promise<GuardRule | null> {
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const tasks = TraceBuilder.build(await CaseData.events(env, name, config), 'task')
    return GuardProposer.propose(MistakeMiner.mine(tasks), tasks).find((r) => r.id === id) ?? null
  }

  /** the same setup twice, the second time with the guard */
  private static async ready(text: string, plan: LabPlan, rule: GuardRule, name: string, path: string, env: CliEnv): Promise<number> {
    const target = join(dirname(path), `${plan.name}-${rule.id}.json`)
    if ((await env.files.read(target)) !== null) {
      env.err(`${target} is already there and was left as it is. Use it, or take it away first.`)
      return 1
    }
    const raw = JSON.parse(text) as { harnesses: { id: string }[] }
    const now = raw.harnesses[0]!
    await env.files.write(target, `${JSON.stringify({ ...raw, name: `${plan.name}-${rule.id}`, harnesses: [now, { ...now, id: `${now.id}+${rule.id}`, guard: rule }] }, null, 2)}\n`)
    env.out(`Wrote ${target}: your setup, and your setup with ${rule.id}. ${LabSchedule.jobs(LabPlanReader.read((await env.files.read(target))!, dirname(target))).length} runs.`)
    env.out('The command in the plan must start Claude Code with Tracemill in it; other agents do not read guards.')
    env.out(`1. bun cli/main.ts lab run ${target}`)
    env.out(`2. bun cli/main.ts prove ${name} ${rule.id} --plan ${target}`)
    return 0
  }

  private static async decide(plan: LabPlan, rule: GuardRule, book: ProofBook, name: string, path: string, env: CliEnv): Promise<number> {
    const [base, other] = plan.harnesses
    const same = (h: LabHarness): string => JSON.stringify([h.model, h.command, h.env, h.ready ?? null])
    if (plan.harnesses.length !== 2 || base!.guard !== undefined || other!.guard === undefined || same(base!) !== same(other!)) {
      env.err('The plan must hold two setups that differ only in the guard, the one without it first.')
      return 1
    }
    if (ProofBook.fixId(other!.guard) !== ProofBook.fixId(rule)) {
      env.err(`The guard in this plan is not the rule the logs of ${name} give now, so its result would be for another rule. Make a new plan.`)
      return 1
    }
    const jobs = LabSchedule.jobs(plan).filter((j) => j.task.set === 'check')
    const { runs } = await new RunLedger(env.files, join(dirname(path), `${plan.name}.runs.jsonl`)).read()
    // a run tried again after it broke has a longer id
    const finished = new Map(runs.filter((r) => r.passed !== null).map((r) => [r.id.replace(/~r\d+$/, ''), r]))
    const left = jobs.filter((j) => !finished.has(j.id)).length
    if (left > 0) {
      env.err(`${left} of ${jobs.length} runs are not finished. A look before the end would make the test unfair. Go on with: lab run ${path}`)
      return 1
    }
    const of = (h: LabHarness) => jobs.filter((j) => j.harness.id === h.id).map((j) => finished.get(j.id)!)
    const { wins, losses, same: equal } = PairedOutcome.of(of(base!), of(other!))
    env.out(`${wins} tasks passed only with it, ${losses} only without it, ${equal} the same.`)
    return ProveCommand.say(await book.decide(rule, wins, losses), name, rule.id, env)
  }

  private static say(v: ProofVerdict, name: string, id: string, env: CliEnv): number {
    const chance = `A useless rule would do this well by luck about ${share(v.p)} of the time; the limit for this test was ${share(v.threshold)}.`
    env.out(v.accepted ? `Proven: ${id} helped on these tasks. ${chance}` : `Not proven: the test did not show that ${id} helps. ${chance}`)
    env.out(v.accepted ? `Switch it on with: guards ${name} --on ${id}` : 'It cannot be switched on; watching it is still possible. The verdict stands for this exact rule.')
    return v.accepted ? 0 : 1
  }
}
