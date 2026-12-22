import { ActivityMapper } from '../../hooks/process/activity-map'
import { TaskEndings } from '../../hooks/process/analysis/task-endings'
import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import { GapAdvice } from '../mining/gap-advice'
import { GapFinder } from '../mining/gap-finder'
import { MistakeMiner } from '../mining/mistake-miner'
import { OutcomeContrast } from '../mining/outcome-contrast'
import { RoutineMiner } from '../mining/routine-miner'
import { JudgeText } from '../judge/judge-text'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: gaps <case> [--root <eventsRoot>] [--json]'
const TOP = 5

/** the repeated mistakes, repeated work and outcome contrast of one case */
export class GapsCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const json = args.includes('--json')
    const a = new CliArgs(args.filter((arg) => arg !== '--json'))
    const [name] = a.positional
    if (name === undefined || a.positional.length !== 1) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const events = await CaseData.events(env, name, config)
    if (events.length === 0) {
      env.err(`No events for ${name}.${await CaseData.known(env)}`)
      return 1
    }
    const mapper = ActivityMapper.shared(config.mapping)
    const traces = TraceBuilder.build(events, 'task')
    const endings = TaskEndings.of(events, mapper)
    const mistakes = MistakeMiner.mine(traces)
    const routines = RoutineMiner.mine(traces)
    const contrast = OutcomeContrast.compare(traces, endings, mapper)
    const gaps = GapFinder.find(mistakes)
    if (json) {
      env.out(JSON.stringify({ case: name, tasks: traces.length, mistakes, routines, contrast, gaps }, GapsCommand.measured, 2))
      return 0
    }
    const lines: string[] = [`Repeated mistakes in ${name} (${traces.length} tasks looked at)`]
    if (mistakes.length === 0) lines.push('No mistake came back in more than one task.')
    mistakes.slice(0, TOP).forEach((m, i) => {
      lines.push(`${i + 1}. ${JudgeText.clean(m.label)}. Seen ${m.occurrences} times in ${m.tasksHit} tasks. ${GapsCommand.tokens(m.tokensSpent, 'spent until it worked again')}`)
      lines.push(`   Could help: ${GapAdvice.for(m, gaps[i].part)}.`)
    })
    if (mistakes.some((m) => m.tokensSpent > 0)) lines.push('In a task where the step never worked again, only the failed calls are counted.')
    lines.push('Work you repeat')
    if (routines.length === 0) lines.push('No repeated work found.')
    routines.slice(0, TOP).forEach((r, i) => {
      lines.push(`${i + 1}. ${JudgeText.clean(r.label)}. In ${r.tasksHit} tasks. ${GapsCommand.tokens(r.tokensPerRun, 'each time')} The commands in it could run as one.`)
    })
    lines.push('What goes with failed tasks')
    if (contrast.length === 0) lines.push('Not enough finished tasks to compare (needs 10 good and 10 failed).')
    else {
      const standing = contrast.filter((c) => c.predictive).slice(0, TOP)
      if (standing.length === 0) lines.push('Nothing stands out between failed and good tasks.')
      standing.forEach((c, i) => {
        lines.push(`${i + 1}. ${JudgeText.clean(c.label)}: in ${c.badWith} of ${c.badTotal} failed tasks, ${c.goodWith} of ${c.goodTotal} good ones.`)
      })
    }
    lines.push('These come from your logs. They show what happens together, not what causes it.')
    env.out(lines.join('\n'))
    return 0
  }

  /** a step always costs tokens, so 0 means the log did not say */
  private static tokens(n: number, when: string): string {
    return n === 0 ? 'Tokens not measured.' : `About ${GapsCommand.count(n)} tokens ${when}.`
  }

  private static measured(key: string, value: unknown): unknown {
    return (key === 'tokensSpent' || key === 'tokensPerRun') && value === 0 ? null : value
  }

  private static count(n: number): string {
    return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)
  }
}
