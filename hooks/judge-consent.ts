import { FirstUseConfig, type FirstUseFiles } from './first-use-config'
import { JudgeSentData } from './process/settings/judge-sent-data'
import { JudgeSettingsReader } from './process/settings/judge-settings'

const QUESTION =
  'Let your own Claude (Haiku) be the judge: check whether your recorded steps made sense, and whether each finished task was done? ' +
  `Of the work Claude Code records, it sends this to Anthropic. ${JudgeSentData.text()} ` +
  'It uses about 1,200 tokens a step, and at most 100,000 per report for steps and tasks together. It stays off unless you say yes. Change it any time: /tracemill judge claude or /tracemill judge off.'

export interface ConsentHost extends FirstUseFiles {
  write(path: string, data: string): Promise<unknown>
  ask(question: string, options: string[]): Promise<string>
}

/** Asks once whether the judge may run. Anything but a yes saves `off`; a judge already chosen is never questioned. */
export class JudgeConsent {
  static readonly YES = 'Yes, check my steps and tasks'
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
