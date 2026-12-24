import { JudgeText } from './judge-text'
import type { TaskJudgeInput, TaskJudgeResult, TaskVerdict } from './task-judge-input'
import { TaskRubric } from './task-rubric'

const MAX_REPLY = 4000
type Settled = Omit<TaskJudgeResult, 'tokens'>

/** Reads a reply about a task as data: a sure answer counts only with a step from the list that was shown. */
export class TaskVerdictParser {
  static parse(raw: string, input: TaskJudgeInput): Settled {
    if (typeof raw !== 'string' || raw.trim() === '') return TaskVerdictParser.unsure('empty reply')
    if (raw.length > MAX_REPLY) return TaskVerdictParser.unsure('reply too long')
    const lines = raw.split('\n').map((l) => l.trim()).filter((l) => l !== '')
    const verdict = lines[0]!.toLowerCase()
    if (verdict !== 'done' && verdict !== 'not_done' && verdict !== 'unsure') return TaskVerdictParser.unsure('reply was not one of done, not_done, unsure')
    const numbered = /^\d{1,2}$/.test(lines[1] ?? '')
    return TaskVerdictParser.settle(verdict, numbered ? Number(lines[1]) : null, lines.slice(numbered ? 2 : 1).join(' '), input)
  }

  /** `step`: the place in the shown list, from 1; without a real one a sure answer becomes unsure */
  static settle(verdict: TaskVerdict, step: number | null, reason: string, input: TaskJudgeInput): Settled {
    if (verdict === 'unsure') return TaskVerdictParser.unsure(reason)
    const shown = step === null ? undefined : TaskRubric.shown(input)[step - 1]
    if (shown === undefined) return TaskVerdictParser.unsure(`answered ${verdict} without a step from the list`)
    return { verdict, evidenceStepId: shown.id, reason: JudgeText.clean(reason) }
  }

  static unsure(reason: string): Settled {
    return { verdict: 'unsure', evidenceStepId: null, reason: JudgeText.clean(reason) }
  }
}
