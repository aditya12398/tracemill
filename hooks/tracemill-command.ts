import { ConfigArgs } from './process/settings/config-args'
import { ConfigError } from './process/settings/config-error'
import { ConfigKeys } from './process/settings/config-keys'
import { SendRefusal } from './process/settings/send-refusal'

export interface TracemillRunner {
  run(argv: string[]): Promise<{ exitCode: number; stdout: string; stderr: string }>
}

const NO_BUN = "Tracemill's settings need bun. Install it from https://bun.sh, then run the command again."

/** `/tracemill <setting> <value>`: applies safe settings through the terminal program; for settings that send data off this machine, answers with the terminal command. */
export class TracemillCommand {
  constructor(private readonly runner: TracemillRunner, private readonly cliPath: string) {}

  /** the display-only reply */
  async handle(args: string): Promise<string> {
    const tokens = args.trim().split(/\s+/).filter((t) => t !== '')
    if (tokens.length === 0) return TracemillCommand.help()
    if (tokens.includes('--confirm-send-data')) return 'The slash command never sends data off this machine. Run it in a terminal with --confirm-send-data.'
    const a = ConfigArgs.parse(tokens)
    if (a.error !== null) return a.error
    const [key, ...rest] = a.words
    if (key === undefined) return TracemillCommand.help()
    let plan
    try {
      plan = ConfigKeys.plan(key, rest, a.options)
    } catch (e) {
      if (e instanceof ConfigError) return e.message
      throw e
    }
    if (plan.send !== null) return SendRefusal.viaSlash(`bun ${this.cliPath}`, key, rest, a.options, plan.send)
    const r = await this.runner.run(['bun', this.cliPath, 'config', ...tokens])
    if (r.exitCode === 0) return r.stdout.trim()
    if (r.exitCode === 127 || /not found|ENOENT/i.test(r.stderr)) return NO_BUN
    return r.stderr.trim() || r.stdout.trim() || 'The setting was not changed.'
  }

  private static help(): string {
    const lines = ConfigKeys.names().map((n) => `  ${n}: ${ConfigKeys.find(n)!.help}`)
    return ['Tracemill settings: /tracemill <setting> <value>', ...lines, 'Example: /tracemill judge claude', 'Settings that send data off this machine (judge jev, judge hosted, judge endpoint, a non-local judge.url) are terminal-only.'].join('\n')
  }
}
