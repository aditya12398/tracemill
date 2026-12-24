import type { SettledTasks } from '../score/settled-tasks'
import type { TaskVerdict } from '../judge/task-judge-input'
import type { SettledBy, TaskSettling } from './task-settling'

const SOURCES: [Exclude<SettledBy, 'open'>, string][] = [['mark', 'your marks'], ['logs', 'logs'], ['judge', 'judge']]
const WORDS: Record<TaskVerdict, string> = { done: 'done', not_done: 'not done', unsure: 'unsure' }
const tasks = (n: number): string => `${n} ${n === 1 ? 'task' : 'tasks'}`

/** Who decided whether each task was done, as Markdown lines */
export class SettlingMarkdown {
  /** the sources Success used, e.g. 'your marks + logs'; null when only the logs were used or nobody was asked */
  static trust(settled: SettledTasks | undefined): string | null {
    const used = SOURCES.filter(([by]) => (settled?.counts[by] ?? 0) > 0)
    return used.length === 0 || (used.length === 1 && used[0]![0] === 'logs') ? null : used.map(([, word]) => word).join(' + ')
  }

  static summary(s: TaskSettling | undefined): string[] {
    if (s === undefined) return []
    if (s.marksError !== undefined) return [`- Success: left out, because your own marks on tasks could not be read: ${s.marksError}`]
    const c = s.counts
    const total = c.mark + c.logs + c.judge + c.open
    const out = [`- Who decided whether a task was done: your marks ${c.mark}, the logs ${c.logs}, the judge ${c.judge}, not settled ${c.open} (of ${tasks(total)}). Tasks not settled are left out of Success`]
    if (s.judged > 0 || s.test !== null) {
      const test = s.test === null
        ? 'not tested on tasks you marked'
        : `${s.test.right} of ${s.test.of} right on tasks you marked, ${Math.round(s.test.low * 100)}% to ${Math.round(s.test.high * 100)}% right at 95% confidence`
      const word = { passed: 'passed, so it decides where neither you nor the logs do', failed: 'not passed, so it decides nothing', untested: 'no full test yet (30 marked tasks, at least one in five done and one in five not done), so it decides nothing' }[s.standing]
      out.push(`- The judge on whole tasks: ${tasks(s.judged)} answered; ${test}: ${word}`)
    }
    return out
  }

  /** a section of its own, only when there is a disagreement */
  static disagreements(s: TaskSettling | undefined, cell: (text: string) => string): string[] {
    if (s === undefined || s.disagreements.length === 0) return []
    return [
      '## Where the judge disagrees',
      '',
      `On ${tasks(s.disagreements.length)} the judge says otherwise than your mark or the logs. This never changes the score.`,
      '',
      '| Task | Request | Decided by | It was | The judge says | Step it points to |',
      '| --- | --- | --- | --- | --- | --- |',
      ...s.disagreements.map((d) =>
        `| \`${cell(d.taskId)}\` | ${cell(d.request) || '—'} | ${d.decidedBy === 'mark' ? 'your mark' : 'the logs'} | ${WORDS[d.decided]} | ${WORDS[d.judge]} | ${d.evidenceStepId === null ? '—' : `\`${cell(d.evidenceStepId)}\``} |`),
      '',
    ]
  }
}
