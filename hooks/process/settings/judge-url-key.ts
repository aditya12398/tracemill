import type { ConfigKey, ConfigPlan } from './config-key'
import { ConfigError } from './config-error'
import { JudgeSettingsReader } from './judge-settings'
import { UrlPolicy } from './url-policy'

export class JudgeUrlKey implements ConfigKey {
  readonly name = 'judge.url'
  readonly help = 'address of the judge server: https://..., or http:// for localhost only (an address off this machine needs --confirm-send-data in a terminal)'

  /** the words that say what a judge reads, shared with `judge hosted` and `judge endpoint` */
  static sendNotice(url: string, keyEnv: string | null): { what: string; where: string } {
    const what = `For each step it checks, Tracemill sends the tool, the first words of the command, the outcome, the stage, up to 10 file paths and the task goal, each cut to 200 characters with secrets replaced. No file contents and no logs. At most ${JudgeSettingsReader.DEFAULT_BUDGET} tokens per build (your token budget).`
    const key = keyEnv === null ? '' : ` Key: read from the environment variable ${keyEnv} when used; never written to disk.`
    return { what, where: `${url}${key}` }
  }

  plan(args: string[]): ConfigPlan {
    if (args.length !== 1) throw new ConfigError(`${this.name} takes one value`)
    const u = UrlPolicy.parse(args[0])
    return {
      // an address off this machine is applied only with --confirm-send-data, so that yes covers this address
      sets: UrlPolicy.isLoopback(u) ? [{ path: ['judge', 'url'], value: u.text }] : [{ path: ['judge', 'url'], value: u.text }, { path: ['judge', 'sendConsentUrl'], value: u.text }],
      send: UrlPolicy.isLoopback(u) ? null : JudgeUrlKey.sendNotice(u.text, null),
      summary: `${this.name} = ${u.text}`,
    }
  }
}
