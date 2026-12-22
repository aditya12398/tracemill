import type { FlagKind } from '../../hooks/process/analysis/flags'
import { CaseAnalysis } from './case-analysis'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: flags <case> [--root <eventsRoot>]'
const KINDS: FlagKind[] = ['idle_wait', 'user_wait', 'loop', 'rework', 'high_cost', 'deviation', 'context_break', 'drift', 'handoff_gap']

export class FlagsCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [name] = a.positional
    if (name === undefined || a.positional.length !== 1) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const events = await CaseData.events(env, name, config)
    if (events.length === 0) {
      await CaseData.unknown(env, name)
      return 1
    }
    const flags = CaseAnalysis.flags(events, config)
    for (const f of flags) env.out(`${f.kind} | ${f.trace_id} | ${f.label} | ${f.measure} ${f.unit}`)
    env.out(`summary: ${KINDS.map((k) => `${k}=${flags.filter((f) => f.kind === k).length}`).join(' ')}`)
    return 0
  }
}
