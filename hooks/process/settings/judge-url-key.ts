import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'
import { JudgeSentData } from './judge-sent-data'
import { JudgeSettingsReader } from './judge-settings'
import { UrlPolicy } from './url-policy'

export class JudgeUrlKey implements ConfigKey {
  readonly name = 'judge.url'
  readonly help = 'address of the judge server: https://..., or http:// for localhost only (an address off this machine needs --confirm-send-data in a terminal)'

  /** the words that say what a judge reads, shared with `judge hosted` and `judge endpoint` */
  static sendNotice(url: string, keyEnv: string | null): { what: string; where: string } {
    const what = `Of every coding agent you record: ${JudgeSentData.text()} At most ${JudgeSettingsReader.DEFAULT_BUDGET} tokens per build (your token budget).`
    const key = keyEnv === null ? '' : ` Key: read from the environment variable ${keyEnv} when used; never written to disk.`
    return { what, where: `${url}${key}` }
  }

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value`)
    const u = UrlPolicy.parse(args[0])
    // the key variable was named for the address before this one: it is cleared, so no key goes to an address it was not named for
    const sets = [{ path: ['judge', 'url'], value: u.text }, { path: ['judge', 'keyEnv'], value: '' }]
    return {
      // an address off this machine is applied only with --confirm-send-data, so that yes covers this address
      sets: UrlPolicy.isLoopback(u) ? sets : [...sets, { path: ['judge', 'sendConsentUrl'], value: u.text }],
      send: UrlPolicy.isLoopback(u) ? null : JudgeUrlKey.sendNotice(u.text, null),
      summary: `${this.name} = ${u.text}. No key is sent to it; if it needs one, name its variable: config judge.keyEnv NAME`,
    }
  }
}
