import type { ConfigOptions } from './config-key'

export interface ParsedConfigArgs {
  words: string[]
  options: ConfigOptions
  confirmSendData: boolean
  /** plain text when an option is wrong */
  error: string | null
}

/** Reads `<key> <value>... [--key-env NAME] [--model NAME] [--confirm-send-data]` in any order. */
export class ConfigArgs {
  static parse(tokens: string[]): ParsedConfigArgs {
    const out: ParsedConfigArgs = { words: [], options: {}, confirmSendData: false, error: null }
    for (let i = 0; i < tokens.length && out.error === null; i++) {
      const t = tokens[i]
      if (t === '--confirm-send-data') out.confirmSendData = true
      else if (t === '--key-env' || t === '--model') {
        const v = tokens[i + 1]
        if (v === undefined) out.error = `${t} needs a value`
        else {
          out.options[t === '--key-env' ? 'keyEnv' : 'model'] = v
          i++
        }
      } else if (t.startsWith('--')) out.error = `Unknown option ${t.length > 40 ? `${t.slice(0, 40)}...` : t}.`
      else out.words.push(t)
    }
    return out
  }
}
