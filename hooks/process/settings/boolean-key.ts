import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'

export class BooleanKey implements ConfigKey {
  constructor(readonly name: string, private readonly path: string[], readonly help: string) {}

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value`)
    if (args[0] !== 'true' && args[0] !== 'false') throw new ConfigError(`${this.name} must be true or false`)
    return { sets: [{ path: this.path, value: args[0] === 'true' }], send: null, summary: `${this.name} = ${args[0]}` }
  }
}
