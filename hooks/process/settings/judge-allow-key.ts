import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'

/**
 * `judge.allow claude|agy`: the user's yes to send steps recorded by other harnesses to that judge's company too.
 * Without it a judge reads only the steps its own company's agent recorded. `judge.allow none` takes the yes back.
 */
export class JudgeAllowKey implements ConfigKey {
  readonly name = 'judge.allow'
  readonly help = 'let the judge read steps from every harness, not only its own company\'s: claude | agy | none (needs --confirm-send-data in a terminal)'

  static readonly WHERE: Record<'claude' | 'agy', string> = {
    claude: 'Anthropic, through your Claude (Haiku)',
    agy: 'Google, through your agy',
  }

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value: claude, agy or none`)
    const v = args[0]
    if (v === 'none') return { sets: [{ path: ['judge', 'sendConsent'], value: '' }], send: null, summary: `${this.name} = none` }
    if (v !== 'claude' && v !== 'agy') throw new ConfigError(`${this.name} takes claude, agy or none`)
    return {
      sets: [{ path: ['judge', 'sendConsent'], value: v }],
      send: {
        what: 'Steps recorded by your other coding agents too, not only by this company\'s own agent: for each step the tool, the first words of the command, the outcome, the stage, up to 10 file paths and the task goal, each cut to 200 characters with secrets replaced. No file contents and no logs.',
        where: JudgeAllowKey.WHERE[v],
      },
      summary: `${this.name} = ${v}`,
    }
  }
}
