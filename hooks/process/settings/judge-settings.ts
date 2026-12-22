import { JudgeKeyEnvKey } from './judge-key-env-key'
import { UrlPolicy } from './url-policy'

export type JudgeKind = 'off' | 'claude' | 'agy' | 'local' | 'hosted' | 'endpoint'
export interface JudgeSettings {
  /** null = never answered, 'off' = turned off; both mean nothing is judged */
  kind: JudgeKind | null
  url: string | null
  /** name of an environment variable, never a key */
  keyEnv: string | null
  model: string | null
  budgetTokens: number
  /** the user agreed to send steps through their agy to Google; off unless set */
  agyConsent?: boolean
}

/** Reads the `judge` block of the config file. Never throws; anything wrong falls back. */
export class JudgeSettingsReader {
  static readonly DEFAULT_BUDGET = 100000
  static readonly DEFAULT_LOCAL_URL = 'http://127.0.0.1:11434/v1'

  static from(rawJudgeBlock: unknown): JudgeSettings {
    const o = typeof rawJudgeBlock === 'object' && rawJudgeBlock !== null && !Array.isArray(rawJudgeBlock) ? (rawJudgeBlock as Record<string, unknown>) : {}
    const kind = o.kind === 'off' || o.kind === 'claude' || o.kind === 'agy' || o.kind === 'local' || o.kind === 'hosted' || o.kind === 'endpoint' ? o.kind : null
    const model = typeof o.model === 'string' && /^[A-Za-z0-9._:/-]{1,100}$/.test(o.model) ? o.model : null
    const b = o.budgetTokens
    return {
      kind,
      url: typeof o.url === 'string' ? JudgeSettingsReader.url(o.url) : null,
      keyEnv: typeof o.keyEnv === 'string' && JudgeKeyEnvKey.isValid(o.keyEnv) ? o.keyEnv : null,
      model,
      agyConsent: o.sendConsent === 'agy',
      budgetTokens: typeof b === 'number' && Number.isInteger(b) && b >= 0 && b <= 10000000 ? b : JudgeSettingsReader.DEFAULT_BUDGET,
    }
  }

  private static url(text: string): string | null {
    try {
      return UrlPolicy.parse(text).text
    } catch {
      return null
    }
  }
}
