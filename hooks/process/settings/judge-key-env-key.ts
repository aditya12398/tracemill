import { Redactor } from '../redactor'
import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'

/** The name of an environment variable that holds the judge's key. The key itself is never stored or read here. */
export class JudgeKeyEnvKey implements ConfigKey {
  readonly name = 'judge.keyEnv'
  readonly help = 'name of the environment variable that holds the judge key (a name, never the key)'

  static isValid(name: string): boolean {
    return /^[A-Z][A-Z0-9_]{0,63}$/.test(name) && Redactor.text(name) === name
  }

  /** returns the name, or throws; the message never repeats a value that could be a key */
  static check(name: string): string {
    if (JudgeKeyEnvKey.isValid(name)) return name
    // only a short plain name is echoed: a pasted key must not reach a message
    const shown = /^[A-Za-z0-9_]{1,30}$/.test(name) && Redactor.text(name) === name ? name : 'That value'
    throw new ConfigError(`${shown} is not an environment variable name. Put the key in an environment variable (for example TRACEMILL_JUDGE_KEY) and give its name here. The key itself is never stored.`)
  }

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value`)
    const v = JudgeKeyEnvKey.check(args[0])
    return { sets: [{ path: ['judge', 'keyEnv'], value: v }], send: null, summary: `${this.name} = ${v}` }
  }
}
