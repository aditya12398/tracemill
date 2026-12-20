import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'

export class JudgeModelKey implements ConfigKey {
  readonly name = 'judge.model'
  readonly help = 'model name the judge asks for (letters, digits and . _ : / -, up to 100)'

  static check(model: string): string {
    if (!/^[A-Za-z0-9._:/-]{1,100}$/.test(model)) throw new ConfigError('judge.model must be 1 to 100 letters, digits or . _ : / -')
    return model
  }

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value`)
    const v = JudgeModelKey.check(args[0])
    return { sets: [{ path: ['judge', 'model'], value: v }], send: null, summary: `${this.name} = ${v}` }
  }
}
