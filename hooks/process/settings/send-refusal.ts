import type { ConfigOptions, SendNotice } from './config-key'

const SAFE = /^[A-Za-z0-9_.:/-]+$/

/** The words for a setting that sends data off this machine and cannot be applied here. One wording for the terminal program and the slash command. */
export class SendRefusal {
  static notice(send: SendNotice): string {
    return `This setting sends data off this machine.\nWhat is sent: ${send.what}\nWhere: ${send.where}`
  }

  /** the notice and the terminal command that applies it; with characters that are unsafe to show, no command */
  static viaSlash(cliCommand: string, key: string, args: string[], options: ConfigOptions, send: SendNotice): string {
    const tokens = [key, ...args]
    if (options.keyEnv !== undefined) tokens.push('--key-env', options.keyEnv)
    if (options.model !== undefined) tokens.push('--model', options.model)
    if (!tokens.every((x) => SAFE.test(x))) return `${SendRefusal.notice(send)}\nNot applied: the setting holds characters a terminal command cannot show safely.`
    return `${SendRefusal.notice(send)}\nRun it in a terminal instead: ${cliCommand} config ${tokens.join(' ')} --confirm-send-data`
  }

  static needsFlag(send: SendNotice): string {
    return `${SendRefusal.notice(send)}\nNothing was changed. Add --confirm-send-data to apply it.`
  }
}
