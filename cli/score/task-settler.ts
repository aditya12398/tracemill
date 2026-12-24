import type { TaskVerdict } from '../judge/task-judge-input'
import type { TaskVerdictSource } from '../judge/task-verdict-source'
import type { SettledBy, TaskDisagreement } from '../report/task-settling'

/** value: 1 done, 0 not done, null when nobody could decide */
export interface Settlement {
  by: SettledBy
  value: number | null
  /** the step the judge's answer rests on, when the judge decided */
  evidenceStepId: string | null
  /** what the judge says against the mark or the logs that decided; it never changes the value */
  disagreement: Pick<TaskDisagreement, 'decidedBy' | 'decided' | 'judge' | 'evidenceStepId'> | null
}

const OPEN: Settlement = { by: 'open', value: null, evidenceStepId: null, disagreement: null }

/**
 * Who decides whether one task was done: the user's mark, then the logs, then a judge that passed its test on tasks the user marked.
 * An `unsure` decides nothing. A mark or an answer exists only for a task that was over when it was given, so a judge never settles one that never ended.
 */
export class TaskSettler {
  private constructor(
    private readonly source: TaskVerdictSource | null,
    /** the judge in use; null when it is off */
    readonly judgeId: string | null,
    /** why the user's marks could not be read; nothing is settled then, because any task might have been marked otherwise */
    readonly marksError: string | null,
  ) {}

  /** nobody but the logs is asked */
  static logsOnly(): TaskSettler {
    return new TaskSettler(null, null, null)
  }

  static with(source: TaskVerdictSource, judgeId: string | null): TaskSettler {
    return new TaskSettler(source, judgeId, null)
  }

  static marksUnreadable(why: string): TaskSettler {
    return new TaskSettler(null, null, why)
  }

  /** false when only the logs are asked: the result then carries no counts by source */
  get asksOthers(): boolean {
    return this.source !== null || this.marksError !== null
  }

  /** logs: what the logs say about the task (1, 0, or null when they cannot decide) */
  settle(taskId: string, logs: number | null): Settlement {
    if (this.marksError !== null) return OPEN
    if (this.source === null) return logs === null ? OPEN : { ...OPEN, by: 'logs', value: logs }
    const facts = this.source.verdictFor(taskId)
    const mark = TaskSettler.value(facts.mark)
    const judge = TaskSettler.value(facts.judge)
    const value = mark ?? logs
    if (value !== null) {
      const by = mark !== null ? 'mark' : 'logs'
      const disagreement = judge === null || judge === value
        ? null
        : { decidedBy: by, decided: TaskSettler.word(value), judge: TaskSettler.word(judge), evidenceStepId: facts.evidenceStepId } as const
      return { by, value, evidenceStepId: null, disagreement }
    }
    if (judge === null || facts.judgeStanding !== 'passed') return OPEN
    return { by: 'judge', value: judge, evidenceStepId: facts.evidenceStepId, disagreement: null }
  }

  private static value(v: TaskVerdict | null): 1 | 0 | null {
    return v === 'done' ? 1 : v === 'not_done' ? 0 : null
  }

  private static word(value: number): TaskVerdict {
    return value === 1 ? 'done' : 'not_done'
  }
}
