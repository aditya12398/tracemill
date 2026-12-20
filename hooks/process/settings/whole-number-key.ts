import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'

export class WholeNumberKey implements ConfigKey {
  constructor(readonly name: string, private readonly path: string[], private readonly min: number, private readonly max: number, readonly help: string) {}

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value`)
    const text = args[0]
    const n = /^[0-9]{1,12}$/.test(text) ? Number(text) : NaN
    if (!(n >= this.min && n <= this.max)) throw new ConfigError(`${this.name} must be a whole number from ${this.min} to ${this.max}`)
    return { sets: [{ path: this.path, value: n }], send: null, summary: `${this.name} = ${n}` }
  }
}
