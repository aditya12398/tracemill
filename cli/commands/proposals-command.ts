import { CaseAnalysis } from './case-analysis'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: proposals <case> [--root <eventsRoot>]'

export class ProposalsCommand {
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
    const proposals = CaseAnalysis.proposals(events, config, await CaseData.dismissed(env))
    if (proposals.length === 0) env.out('no proposals')
    for (const p of proposals) env.out(`${p.id} | ${p.finding} | ${p.target} | ${p.text} | ${p.saving.basis}`)
    return 0
  }
}
