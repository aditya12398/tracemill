import type { ConfigKey, ConfigOptions, ConfigPlan, ConfigSet } from './config-key'
import { ConfigError } from './config-error'
import { JudgeKeyEnvKey } from './judge-key-env-key'
import { JudgeModelKey } from './judge-model-key'
import { JudgeUrlKey } from './judge-url-key'
import { LocalModelAllowlist } from './local-model-allowlist'
import { UrlPolicy } from './url-policy'

export class JudgeKey implements ConfigKey {
  readonly name = 'judge'
  readonly help = 'who judges steps: claude | local [--model NAME] | hosted <https address> --key-env NAME | endpoint <address> [--key-env NAME] [--model NAME]'

  plan(args: string[], options: ConfigOptions): ConfigPlan {
    const kind = args[0]
    switch (kind) {
      case 'claude':
        if (args.length !== 1) throw new ConfigError('judge claude takes no values')
        if (options.keyEnv !== undefined || options.model !== undefined) throw new ConfigError('judge claude takes no options')
        return JudgeKey.done(kind, [])
      case 'local': {
        if (args.length !== 1) throw new ConfigError('judge local takes no address; use judge endpoint for that')
        if (options.keyEnv !== undefined) throw new ConfigError('judge local takes only --model')
        const sets: ConfigSet[] = []
        if (options.model !== undefined) {
          const model = JudgeModelKey.check(options.model)
          if (LocalModelAllowlist.match(model) === null) {
            throw new ConfigError(`${model} is not on the list of Apache-2.0 judge models (${LocalModelAllowlist.ENTRIES.map((e) => e.display).join(', ')})`)
          }
          sets.push({ path: ['judge', 'model'], value: model })
        }
        return JudgeKey.done(kind, sets)
      }
      case 'hosted':
      case 'endpoint':
        return JudgeKey.remote(kind, args, options)
      default:
        throw new ConfigError('judge needs one of: claude, local, hosted, endpoint')
    }
  }

  private static remote(kind: 'hosted' | 'endpoint', args: string[], options: ConfigOptions): ConfigPlan {
    if (args.length !== 2) throw new ConfigError(`judge ${kind} needs one address, for example: judge ${kind} https://example.com/v1`)
    const url = UrlPolicy.parse(args[1], { httpsOnly: kind === 'hosted' })
    if (kind === 'hosted' && options.keyEnv === undefined) throw new ConfigError('judge hosted needs --key-env NAME: the environment variable that holds your key')
    const keyEnv = options.keyEnv === undefined ? null : JudgeKeyEnvKey.check(options.keyEnv)
    const model = options.model === undefined ? null : JudgeModelKey.check(options.model)
    const sets: ConfigSet[] = [{ path: ['judge', 'url'], value: url.text }]
    if (keyEnv !== null) sets.push({ path: ['judge', 'keyEnv'], value: keyEnv })
    if (model !== null) sets.push({ path: ['judge', 'model'], value: model })
    return { ...JudgeKey.done(kind, sets), send: JudgeUrlKey.sendNotice(url.text, keyEnv) }
  }

  private static done(kind: string, rest: ConfigSet[]): ConfigPlan {
    return { sets: [{ path: ['judge', 'kind'], value: kind }, ...rest], send: null, summary: `judge = ${kind}` }
  }
}
