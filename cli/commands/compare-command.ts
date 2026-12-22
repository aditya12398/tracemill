import { RunComparison } from '../../hooks/process/analysis/comparison'
import { type Comparison, type Dimension, GroupComparison } from '../../hooks/process/analysis/group-comparison'
import { type Format, GroupFormat } from '../../hooks/process/analysis/group-format'
import { TaskProfiler } from '../../hooks/process/analysis/task-profiler'
import { CaseAnalysis } from './case-analysis'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = [
  'usage: compare <caseA> <caseB> [--root <eventsRoot>]',
  '       compare <case> --by harness|model|branch|run [--sides a,b] [--only dim=value] [--format md|csv|json] [--root <eventsRoot>]',
].join('\n')
const NO_BRANCH = 'no branch is known for these sessions'

type Shown = Exclude<Dimension, 'group'>
const DIMENSIONS: readonly string[] = ['harness', 'model', 'branch', 'run']
const FORMATS: readonly string[] = ['md', 'csv', 'json']

function isShown(x: string | undefined): x is Shown {
  return x !== undefined && DIMENSIONS.includes(x)
}

function isFormat(x: string): x is Format {
  return FORMATS.includes(x)
}

export class CompareCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    if (args.includes('--by')) return CompareCommand.group(args, env)
    return CompareCommand.pair(args, env)
  }

  private static async pair(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [first, second] = a.positional
    if (second === undefined || a.positional.length !== 2) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const [ea, eb] = [await CaseData.events(env, first, config), await CaseData.events(env, second, config)]
    for (const [name, events] of [[first, ea], [second, eb]] as const) {
      if (events.length > 0) continue
      env.err(`no events found for ${name}`)
      return 1
    }
    const sa = CaseAnalysis.summary(ea, config)
    const sb = CaseAnalysis.summary(eb, config)
    const row = (stage: string, a: number, b: number, ms: number, tokens: number, loops: number): string =>
      `${stage} | ${a} | ${b} | ${ms} | ${tokens} | ${loops}`
    env.out('stage | a ms | b ms | delta | tokens | loops')
    env.out(row('total', sa.total.ms, sb.total.ms, sb.total.ms - sa.total.ms, sb.total.tokens - sa.total.tokens, sb.total.loops - sa.total.loops))
    for (const d of RunComparison.compare(sa, sb)) {
      env.out(row(d.stage, d.a?.ms ?? 0, d.b?.ms ?? 0, d.msDelta, d.tokensDelta, d.loopsDelta))
    }
    return 0
  }

  private static async group(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const by = a.flag('--by')
    const format = a.flag('--format') ?? 'md'
    const only = a.flag('--only')
    const parsedOnly = only === undefined ? undefined : CompareCommand.only(only)
    if (a.positional.length !== 1 || !isShown(by) || !isFormat(format) || parsedOnly === null) {
      env.err(USAGE)
      return 2
    }
    const [name] = a.positional
    const sides = a.flag('--sides')
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const events = await CaseData.events(env, name, config)
    if (events.length === 0) {
      env.err(`no events found for ${name}`)
      return 1
    }
    const profiles = TaskProfiler.of(events, config)
    const ids = [...new Set(profiles.map((p) => p.session_id))]
    const branches = by === 'branch' || parsedOnly?.dim === 'branch' ? (await env.sessionBranches?.(ids)) ?? {} : {}
    if (by === 'branch' && Object.keys(branches).length === 0) {
      env.err(NO_BRANCH)
      return CompareCommand.print(GroupFormat.of({ sides: [], choices: [], rows: [] }, by, format), env)
    }

    let comparison: Comparison
    try {
      comparison = GroupComparison.of(profiles, {
        by,
        sides: sides === undefined ? undefined : sides.split(','),
        only: parsedOnly,
        branches,
      }, config.thresholds.tooFew)
    } catch (e) {
      env.err(e instanceof Error ? e.message : String(e))
      return 1
    }
    return CompareCommand.print(GroupFormat.of(comparison, by, format), env)
  }

  /** `--only dim=value`; the value may hold `=`. Null when the shape is wrong. */
  private static only(raw: string): { dim: Dimension; value: string } | null {
    const at = raw.indexOf('=')
    if (at < 0) return null
    const dim = raw.slice(0, at)
    const value = raw.slice(at + 1)
    if (!isShown(dim) || value === '') return null
    return { dim, value }
  }

  /** the text without its final newline, as env.out adds one */
  private static print(text: string, env: CliEnv): number {
    env.out(text.replace(/\n$/, ''))
    return 0
  }
}
