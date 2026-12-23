import { BooleanKey } from './boolean-key'
import { ConfigError } from './config-error'
import type { ConfigKey, ConfigOptions, ConfigPlan } from './config-key'
import { JudgeKey } from './judge-key'
import { JudgeKeyEnvKey } from './judge-key-env-key'
import { JudgeModelKey } from './judge-model-key'
import { JudgeUrlKey } from './judge-url-key'
import { JudgeAllowKey } from './judge-allow-key'
import { WholeNumberKey } from './whole-number-key'

const t = (name: string, min: number, max: number, help: string) => new WholeNumberKey(`thresholds.${name}`, ['thresholds', name], min, max, help)

const KEYS: ConfigKey[] = [
  new JudgeKey(),
  new JudgeUrlKey(),
  new JudgeAllowKey(),
  new JudgeKeyEnvKey(),
  new JudgeModelKey(),
  new WholeNumberKey('judge.budgetTokens', ['judge', 'budgetTokens'], 0, 10000000, 'most tokens the judge may use per build (0 to 10000000)'),
  t('idleMs', 1000, 864000000, 'gap that counts as an idle or user wait, in ms (1000 to 864000000)'),
  t('awayMs', 1000, 864000000, 'gap that means you had left, in ms (1000 to 864000000)'),
  t('costMs', 1000, 864000000, 'time limit for a high-cost flag, in ms (1000 to 864000000)'),
  t('loopCount', 1, 1000, 'runs of the same step before it can be a loop (1 to 1000)'),
  t('loopFailures', 0, 1000, 'how many of those runs must fail; 0 counts every repeat (0 to 1000)'),
  t('costTokens', 1, 1000000000, 'token limit for a high-cost flag (1 to 1000000000)'),
  t('too_few', 1, 1000, 'fewer tasks than this shows as "too few" in comparisons (1 to 1000)'),
  t('stallCalls', 1, 10000, 'tool calls with no progress before an Off track flag (1 to 10000)'),
  new BooleanKey('viewer.autoBuild', ['viewer', 'autoBuild'], 'rebuild the viewer at session start and end (true or false)'),
  new BooleanKey('viewer.openOnStart', ['viewer', 'openOnStart'], 'also open the viewer in the browser at session start (true or false)'),
]

/** The settings that may be written, and nothing else. */
export class ConfigKeys {
  static names(): string[] {
    return KEYS.map((k) => k.name).sort()
  }

  static find(name: string): ConfigKey | null {
    return KEYS.find((k) => k.name === name) ?? null
  }

  static plan(name: string, args: string[], options: ConfigOptions): ConfigPlan {
    const key = ConfigKeys.find(name)
    if (key === null) {
      const shown = /^[A-Za-z0-9_.-]{1,60}$/.test(name) ? name : 'that'
      throw new ConfigError(`unknown setting ${shown}. Settings: ${ConfigKeys.names().join(', ')}`)
    }
    return key.plan(args, options)
  }
}
