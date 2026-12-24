import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'
import { JudgeSentData } from './judge-sent-data'

/**
 * `judge.allow claude|agy`: the user's yes to send steps and tasks recorded by other harnesses to that judge's company too.
 * Without it a judge reads only the work its own company's agent recorded. `judge.allow none` takes the yes back.
 */
export class JudgeAllowKey implements ConfigKey {
  readonly name = 'judge.allow'
  readonly help = 'let the judge read steps and tasks from every harness, not only its own company\'s: claude | agy | none (needs --confirm-send-data in a terminal)'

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
        what: `Work recorded by your other coding agents too, not only by this company's own agent. ${JudgeSentData.text()}`,
        where: JudgeAllowKey.WHERE[v],
      },
      summary: `${this.name} = ${v}`,
    }
  }
}
