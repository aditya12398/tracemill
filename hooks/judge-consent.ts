import { FirstUseConfig, type FirstUseFiles } from './first-use-config'
import { JudgeSettingsReader } from './process/settings/judge-settings'

const QUESTION =
  'Let your own Claude (Haiku) check whether your recorded steps made sense? For up to 8 recent steps of each task it sends the tool, command name, file paths, result and the start of your request to Anthropic. It uses about 1,200 tokens a step, at most 100,000 per report. It stays off unless you say yes. Change it any time: /tracemill judge claude or /tracemill judge off.'

export interface ConsentHost extends FirstUseFiles {
  write(path: string, data: string): Promise<unknown>
  ask(question: string, options: string[]): Promise<string>
}

/** Asks once whether the AI check may run. Anything but a yes saves `off`; a judge already chosen is never questioned. */
export class JudgeConsent {
  static readonly YES = 'Yes, check my steps'
  static readonly NO = 'No, keep it off'
  private readonly config: FirstUseConfig

  constructor(private readonly host: ConsentHost, home: string) {
    this.config = new FirstUseConfig(host, home)
  }

  async run(): Promise<void> {
    const before = await this.config.load()
    if (before === null || JudgeConsent.chosen(before)) return
    let answer: string = JudgeConsent.NO
    try {
      answer = await this.host.ask(QUESTION, [JudgeConsent.YES, JudgeConsent.NO])
    } catch {
      // dismissed: off, and not asked again
    }
    // read again: the file may have been edited while the question was open
    const now = await this.config.load()
    if (now === null || JudgeConsent.chosen(now)) return
    const judge = typeof now.judge === 'object' && now.judge !== null && !Array.isArray(now.judge) ? now.judge : {}
    const kind = answer === JudgeConsent.YES ? 'claude' : 'off'
    await this.host.write(this.config.path, `${JSON.stringify({ ...now, judge: { ...judge, kind } }, null, 2)}\n`)
  }

  private static chosen(config: Record<string, unknown>): boolean {
    return JudgeSettingsReader.from(config.judge).kind !== null
  }
}
