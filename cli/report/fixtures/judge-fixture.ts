import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import type { JudgeStatusSnapshot, ReportData } from '../report-data'
import type { SettledBy, TaskSettling } from '../task-settling'
import { makeReportFixture } from './report-fixture'

export type JudgeFixtureState = 'not-asked' | 'off' | 'stopped' | 'untested' | 'short-test' | 'failed' | 'passed' | 'passed-none' | 'marks-error' | 'notice' | 'no-tasks' | 'demo'

/** The report fixture in every state the Judge page can be in. All answers and marks here are made up. */
export class JudgeFixture {
  static readonly STATES: JudgeFixtureState[] = ['not-asked', 'off', 'stopped', 'untested', 'short-test', 'failed', 'passed', 'passed-none', 'marks-error', 'notice', 'no-tasks', 'demo']

  static data(state: JudgeFixtureState, base: ReportData = makeReportFixture()): ReportData {
    const on = { answers: { yes: 160, no: 12, unsure: 14 }, consent: 'yes', tested: 'passed', held: 0, notice: null } as const
    const off = { active: '', activeLabel: 'Off', tokensUsed: 0, answers: undefined }
    const judge = (extra: Partial<JudgeStatusSnapshot>): ReportData => ({ ...base, judge: { ...base.judge, activeLabel: 'Claude Haiku (your Claude)', ...on, ...extra } })
    const test = (right: number, low: number, high: number, of = 30): TaskSettling['test'] => ({ right, of, low, high })
    const settled = (kinds: SettledBy[], extra: Partial<TaskSettling> = {}): TaskSettling => JudgeFixture.settling(base, kinds, extra)
    const full = { marked: { sure: 30, needed: 30 }, judged: 9 }
    const passed = (kinds: SettledBy[]): TaskSettling => settled(kinds, { ...full, test: test(28, 0.787, 0.982), standing: 'passed' })
    switch (state) {
      case 'not-asked': return judge({ ...off, consent: 'not-asked', tested: 'untested', tasks: settled(['logs', 'logs', 'logs', 'open']) })
      case 'off': return judge({ ...off, consent: 'no', tested: 'untested', tasks: settled(['logs', 'logs', 'logs', 'open']) })
      case 'stopped': return judge({ ...off, notice: 'Judge is off: the claude command was not found. The rest of the report is unchanged.', tested: 'untested', tasks: settled(['logs', 'logs', 'logs', 'open']) })
      case 'untested': return judge({ tasks: settled(['mark', 'logs', 'logs', 'open'], { judged: 9, marked: { sure: 12, needed: 30 } }) })
      case 'short-test': return judge({ tasks: settled(['mark', 'logs', 'logs', 'open'], { judged: 9, marked: { sure: 12, needed: 30 }, test: test(11, 0.646, 0.985, 12) }) })
      case 'failed': return judge({ tasks: settled(['mark', 'logs', 'logs', 'open'], { ...full, test: test(20, 0.488, 0.808), standing: 'failed' }) })
      case 'passed': return judge({ tasks: passed(['mark', 'logs', 'logs', 'judge', 'open']) })
      case 'passed-none': return judge({ tasks: { ...passed(['logs', 'logs', 'open']), disagreements: [] } })
      case 'marks-error': return judge({ tasks: settled(['logs', 'logs', 'logs', 'open'], { marked: { sure: 0, needed: 30 }, marksError: 'task-marks.json is not valid JSON' }) })
      case 'notice': return judge({ held: 7, notice: 'Judge is working in the background on 4 more tasks. The next report includes them.', tasks: passed(['mark', 'logs', 'logs', 'judge', 'open']) })
      case 'no-tasks': return judge({ tasks: undefined })
      case 'demo': return { ...judge({ tasks: passed(['mark', 'logs', 'logs', 'logs', 'judge', 'open']) }), demo: true }
    }
  }

  /** every task of the log, settled by `kinds` in turn; the first two carry a disagreement */
  private static settling(data: ReportData, kinds: SettledBy[], extra: Partial<TaskSettling>): TaskSettling {
    const counts: TaskSettling['counts'] = { mark: 0, logs: 0, judge: 0, open: 0 }
    const by: TaskSettling['by'] = {}
    const keys = [...new Set(data.events.map((e) => TaskTags.key(e)))]
    keys.forEach((key, i) => {
      const kind = kinds[i % kinds.length]!
      by[key] = kind
      counts[kind]++
    })
    const step = data.events.find((e) => TaskTags.key(e) === keys[0])!.id
    return {
      counts,
      by,
      disagreements: extra.judged ? [
        { taskId: keys[0]!, request: 'Add a discount code field', decidedBy: 'mark', decided: 'done', judge: 'not_done', evidenceStepId: step },
        { taskId: keys[1]!, request: 'Fix the cart total', decidedBy: 'logs', decided: 'not_done', judge: 'done', evidenceStepId: null },
      ] : [],
      judged: 0,
      marked: { sure: 0, needed: 30 },
      test: null,
      standing: 'untested',
      ...extra,
    }
  }
}
