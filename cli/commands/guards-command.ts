import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import { GuardProposer } from '../guards/guard-proposer'
import { GuardReplay, type ReplayResult } from '../guards/guard-replay'
import { MistakeMiner } from '../mining/mistake-miner'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: guards <case> [--root <eventsRoot>] [--json]'
const MIN_CASES = 5
const WORTH = 0.6
const IN_THE_WAY = 0.5
const FOOTER = 'Nothing is turned on. These numbers come from past logs; a live run can differ, because a stopped step changes what comes next.'
const NONE = 'No guard fits what the logs show.'

interface Found { rule: GuardRule; replay: ReplayResult; verdict: string }

/** the guards that would have fitted one case, with how they would have done on its past sessions */
export class GuardsCommand {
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
      env.err(`No events for ${name}.`)
      return 1
    }
    const tasks = TraceBuilder.build(events, 'task')
    const sessions = TraceBuilder.build(events, 'session')
    const rules = GuardProposer.propose(MistakeMiner.mine(tasks), tasks)
    const found: Found[] = rules.map((rule) => {
      const replay = GuardReplay.run(rule, sessions)
      return { rule, replay, verdict: GuardsCommand.verdict(rule, replay) }
    })
    if (json) {
      env.out(JSON.stringify({ case: name, guards: found.map((f) => ({ rule: f.rule, replay: f.replay, verdict: f.verdict })) }, null, 2))
      return 0
    }
    if (found.length === 0) {
      env.out(NONE)
      return 0
    }
    const lines: string[] = [`Guards that would fit ${name}`]
    found.forEach((f, i) => {
      const r = f.replay
      lines.push(`${i + 1}. ${f.rule.title}`)
      if (f.rule.action === 'ask') lines.push(`   In your past sessions it would have asked on ${r.fired} of ${r.applied} such steps.`)
      else lines.push(`   In your past sessions it would have stepped in ${r.fired} ${r.fired === 1 ? 'time' : 'times'}: ${r.caught} on ${r.caught === 1 ? 'a step' : 'steps'} that failed, ${r.falseAlarms} on ${r.falseAlarms === 1 ? 'a step' : 'steps'} that worked.`)
      lines.push(`   Verdict: ${f.verdict}.`)
    })
    lines.push(FOOTER)
    env.out(lines.join('\n'))
    return 0
  }

  /** an ask is a habit, not a prediction that the step fails, so its past outcomes cannot say whether it is right */
  private static verdict(rule: GuardRule, r: ReplayResult): string {
    if (rule.action === 'ask') return r.fired === 0 ? 'you already do this' : 'your choice, the logs cannot say if it helps'
    if (r.caught + r.falseAlarms < MIN_CASES) return 'too few cases to say'
    if (r.rightLow !== null && r.rightLow >= WORTH) return 'worth trying'
    if (r.right !== null && r.right < IN_THE_WAY) return 'would get in your way'
    return 'not clear yet'
  }
}
