import type { Range } from '../harness/harness-data'
import { HarnessMeasurer } from '../harness/harness-measurer'
import { PairedOutcome } from '../harness/paired-outcome'
import type { RunRecord } from '../harness/run-record'
import type { LabPlan } from './lab-plan'
import { LabSchedule } from './lab-schedule'

const NO_NUMBERS = 'no numbers yet'
const NOT_MEASURED = 'not measured'

/** a verdict from fewer tasks would mostly be luck */
const MIN_TASKS = 20

/** the text of a plan's runs: each harness, then each harness against the first one; the sealed tasks only when they are opened */
export class LabReport {
  static text(plan: LabPlan, all: RunRecord[], openSealed = false): string {
    const jobs = LabSchedule.jobs(plan)
    const ids = new Set(jobs.map((j) => j.id))
    // the set comes from the plan as it is now: a task sealed later is closed with its old runs
    const sets = new Map(plan.tasks.map((t) => [t.id, t.set]))
    const current = all.filter((r) => ids.has(r.id.replace(/~r\d+$/, ''))).map((r) => ({ ...r, set: sets.get(r.taskId) ?? r.set }))
    const open = current.filter((r) => r.set !== 'sealed')
    const lines = [`lab ${plan.name}`, ...LabReport.section(plan, open, '')]
    const sealed = plan.tasks.filter((t) => t.set === 'sealed').length
    if (sealed > 0 && openSealed) lines.push(...LabReport.section(plan, current.filter((r) => r.set === 'sealed'), ', sealed tasks'))
    if (sealed > 0 && !openSealed) lines.push(`Sealed tasks: ${sealed}, not opened. Open them once, at the very end, with --open-sealed.`)
    lines.push(`Runs: ${current.filter((r) => r.passed !== null).length} of ${jobs.length}.`)
    if (all.length > current.length) lines.push(`${all.length - current.length} runs of an older version of the plan are left out.`)
    return lines.join('\n')
  }

  private static section(plan: LabPlan, runs: RunRecord[], suffix: string): string[] {
    if (!runs.some((r) => r.passed !== null)) return [`${NO_NUMBERS}${suffix}`]
    const [base, ...others] = plan.harnesses
    return [
      ...plan.harnesses.map((h) => LabReport.harnessLine(h.id, suffix, runs.filter((r) => r.harnessId === h.id), plan.seed)),
      ...others.map((h) => LabReport.liftLine(base.id, h.id, suffix, runs, plan.seed)),
    ]
  }

  private static harnessLine(id: string, suffix: string, runs: RunRecord[], seed: number): string {
    const m = HarnessMeasurer.measure(runs, seed)
    const finished = m.finished === null ? NO_NUMBERS : `finished ${pct(m.finished.mean)} (range ${pct(m.finished.lo)} to ${pct(m.finished.hi)}, ${many(m.finished.tasks, 'task')}, ${many(m.finished.runs, 'run')})`
    const tokens = `tokens per finished task ${m.tokensPerFinished === null ? NOT_MEASURED : Math.round(m.tokensPerFinished)}`
    const repeat = `repeated mistakes ${m.repeatRate === null ? NOT_MEASURED : pct(m.repeatRate)}`
    const steady = `tasks passed every time ${m.consistency === null ? NOT_MEASURED : pct(m.consistency)}`
    return `${id}${suffix}: ${finished}, ${tokens}, ${repeat}, ${steady}, broken runs ${m.broken}`
  }

  private static liftLine(base: string, other: string, suffix: string, runs: RunRecord[], seed: number): string {
    const baseRuns = runs.filter((r) => r.harnessId === base)
    const otherRuns = runs.filter((r) => r.harnessId === other)
    const lift = HarnessMeasurer.lift(baseRuns, otherRuns, seed)
    const paired = PairedOutcome.of(baseRuns, otherRuns)
    const sets = `${paired.wins} wins, ${paired.losses} losses, ${paired.same} same tasks`
    if (lift === null) return `${other} over ${base}${suffix}: ${NO_NUMBERS}, ${sets}`
    return `${other} over ${base}${suffix}: ${points(lift.mean)} points (range ${points(lift.lo)} to ${points(lift.hi)}, ${many(lift.tasks, 'task')}, ${many(lift.runs, 'run')}), ${sets}: ${verdict(lift, base)}`
  }
}

const many = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

const pct = (x: number): string => `${Math.round(x * 100)}%`

const points = (x: number): string => `${x > 0 ? '+' : ''}${Math.round(x * 100)}`

function verdict(r: Range, base: string): string {
  if (r.tasks < MIN_TASKS) return 'too few tasks to say'
  if (r.lo > 0) return `better than ${base} on these tasks`
  if (r.hi < 0) return `worse than ${base} on these tasks`
  return 'no difference shown yet'
}
