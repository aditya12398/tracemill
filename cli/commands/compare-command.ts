import { RunComparison } from '../../hooks/process/analysis/comparison'
import { CaseAnalysis } from './case-analysis'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: compare <caseA> <caseB> [--root <eventsRoot>]'

export class CompareCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [first, second] = a.positional
    if (second === undefined || a.positional.length !== 2) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const sa = CaseAnalysis.summary(await CaseData.events(env, first, config), config)
    const sb = CaseAnalysis.summary(await CaseData.events(env, second, config), config)
    const row = (stage: string, a: number, b: number, ms: number, tokens: number, loops: number): string =>
      `${stage} | ${a} | ${b} | ${ms} | ${tokens} | ${loops}`
    env.out('stage | a ms | b ms | delta | tokens | loops')
    env.out(row('total', sa.total.ms, sb.total.ms, sb.total.ms - sa.total.ms, sb.total.tokens - sa.total.tokens, sb.total.loops - sa.total.loops))
    for (const d of RunComparison.compare(sa, sb)) {
      env.out(row(d.stage, d.a?.ms ?? 0, d.b?.ms ?? 0, d.msDelta, d.tokensDelta, d.loopsDelta))
    }
    return 0
  }
}
