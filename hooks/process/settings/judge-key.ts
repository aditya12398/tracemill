import type { ConfigKey, ConfigOptions, ConfigPlan, ConfigSet } from './config-key'
import { ConfigError } from './config-error'
import { JudgeKeyEnvKey } from './judge-key-env-key'
import { JudgeModelKey } from './judge-model-key'
import { AGY_DEFAULT_MODEL, HOSTED_JUDGE_PRESETS, JEV_JUDGE } from './judge-presets'
import { JudgeUrlKey } from './judge-url-key'
import { LocalModelAllowlist } from './local-model-allowlist'
import { UrlPolicy } from './url-policy'

export class JudgeKey implements ConfigKey {
  readonly name = 'judge'
  readonly help = 'who judges steps: off | claude | agy [--model NAME] | gemini [--model NAME] [--key-env NAME] | deepseek [--model NAME] [--key-env NAME] | jev [--model NAME] [--key-env NAME] | local [--model NAME] | hosted <https address> --key-env NAME | endpoint <address> [--key-env NAME] [--model NAME]'

  plan(args: string[], options: ConfigOptions): ConfigPlan {
    const kind = args[0]
    switch (kind) {
      case 'off':
        if (args.length !== 1) throw new ConfigError('judge off takes no values')
        if (options.keyEnv !== undefined || options.model !== undefined) throw new ConfigError('judge off takes no options')
        return JudgeKey.done(kind, [])
      case 'claude':
        if (args.length !== 1) throw new ConfigError('judge claude takes no values')
        if (options.keyEnv !== undefined || options.model !== undefined) throw new ConfigError('judge claude takes no options')
        return { ...JudgeKey.done(kind, []), summary: 'judge = claude. When a report is built, up to 8 recent steps of each task (tool, command, file paths) and the start of your request go to Anthropic through your own Claude. To stop: config judge off' }
      case 'agy': {
        if (args.length !== 1) throw new ConfigError('judge agy takes no values')
        if (options.keyEnv !== undefined) throw new ConfigError('judge agy takes only --model')
        const sets: ConfigSet[] = []
        if (options.model !== undefined) {
          sets.push({ path: ['judge', 'model'], value: JudgeModelKey.check(options.model) })
        }
        return {
          sets: [{ path: ['judge', 'kind'], value: 'agy' }, { path: ['judge', 'sendConsent'], value: 'agy' }, ...sets],
          send: { what: 'up to 8 recent steps of each task (tool, command, file paths), with the start of your request', where: 'Google, through your own agy' },
          summary: `judge = agy (${options.model ?? AGY_DEFAULT_MODEL})`,
        }
      }
      case 'gemini':
      case 'deepseek': {
        if (args.length !== 1) throw new ConfigError(`judge ${kind} takes no address; use judge hosted for custom endpoints`)
        const preset = HOSTED_JUDGE_PRESETS[kind]
        const keyEnv = JudgeKeyEnvKey.check(options.keyEnv ?? preset.defaultKeyEnv)
        const model = JudgeModelKey.check(options.model ?? preset.defaultModel)
        return {
          sets: [
            { path: ['judge', 'kind'], value: 'hosted' },
            { path: ['judge', 'url'], value: preset.url },
            { path: ['judge', 'sendConsent'], value: 'hosted' },
            { path: ['judge', 'sendConsentUrl'], value: preset.url },
            { path: ['judge', 'keyEnv'], value: keyEnv },
            { path: ['judge', 'model'], value: model },
          ],
          send: JudgeUrlKey.sendNotice(preset.url, keyEnv),
          summary: `judge = hosted (${preset.label}: ${model})`,
        }
      }
      case 'jev': {
        if (args.length !== 1) throw new ConfigError('judge jev takes no address')
        const keyEnv = options.keyEnv === undefined ? '' : JudgeKeyEnvKey.check(options.keyEnv)
        const model = options.model === undefined ? '' : JudgeModelKey.check(options.model)
        return {
          // key variable and model are always written ('' = Jev's own default), so none set for another judge is sent to this address
          sets: [
            { path: ['judge', 'kind'], value: 'jev' }, { path: ['judge', 'sendConsent'], value: 'jev' },
            { path: ['judge', 'keyEnv'], value: keyEnv }, { path: ['judge', 'model'], value: model },
          ],
          send: JudgeKey.jevNotice(keyEnv || JEV_JUDGE.defaultKeyEnv),
          summary: `judge = jev (${model || JEV_JUDGE.defaultModel})`,
        }
      }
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
        throw new ConfigError('judge needs one of: off, claude, agy, gemini, deepseek, jev, local, hosted, endpoint')
    }
  }

  private static remote(kind: 'hosted' | 'endpoint', args: string[], options: ConfigOptions): ConfigPlan {
    if (args.length !== 2) throw new ConfigError(`judge ${kind} needs one address, for example: judge ${kind} https://example.com/v1`)
    const url = UrlPolicy.parse(args[1], { httpsOnly: kind === 'hosted' })
    if (kind === 'hosted' && options.keyEnv === undefined) throw new ConfigError('judge hosted needs --key-env NAME: the environment variable that holds your key')
    const keyEnv = options.keyEnv === undefined ? null : JudgeKeyEnvKey.check(options.keyEnv)
    const model = options.model === undefined ? null : JudgeModelKey.check(options.model)
    const sets: ConfigSet[] = [{ path: ['judge', 'url'], value: url.text }]
    // applied only with --confirm-send-data: that yes is saved with the address it was given for
    sets.push({ path: ['judge', 'sendConsent'], value: kind }, { path: ['judge', 'sendConsentUrl'], value: url.text })
    // without a key the notice says so, and a key variable set for another judge must not go to this address
    sets.push({ path: ['judge', 'keyEnv'], value: keyEnv ?? '' })
    if (model !== null) sets.push({ path: ['judge', 'model'], value: model })
    return { ...JudgeKey.done(kind, sets), send: JudgeUrlKey.sendNotice(url.text, keyEnv) }
  }

  private static jevNotice(keyEnv: string): { what: string; where: string } {
    return {
      what: `Of every coding agent you record: up to 8 recent steps of each task (tool, first words of the command, stage, outcome, up to 10 file paths), the start of your request, the task's type, its step and failure counts, whether its last test passed and whether it was committed; each text cut to 200 characters with secrets replaced. No file contents and no logs. At most your token budget per build.`,
      where: `TypeSafe (${JEV_JUDGE.url}). Key: read from the environment variable ${keyEnv} when used; never written to disk.`,
    }
  }

  private static done(kind: string, rest: ConfigSet[]): ConfigPlan {
    return { sets: [{ path: ['judge', 'kind'], value: kind }, ...rest], send: null, summary: `judge = ${kind}` }
  }
}
