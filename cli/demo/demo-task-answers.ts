import { taskIdOf, type TaskMark } from '../judge/task-mark'
import type { TaskJudgeInput, TaskJudgeResult, TaskVerdict } from '../judge/task-judge-input'
import type { TaskRef } from '../judge/project-task-jobs'
import { DemoMarks } from './demo-marks'

const OTHER: Record<TaskVerdict, TaskVerdict> = { done: 'not_done', not_done: 'done', unsure: 'done' }
const REASONS: Record<TaskVerdict, string> = {
  done: 'Made-up answer: the last steps end on a passing check or a commit.',
  not_done: 'Made-up answer: the last steps do not show the request carried out.',
  unsure: 'Made-up answer: no clear sign either way.',
}

/** The sample judge's made-up answers about whole tasks: mostly right, wrong now and then, so a disagreement can be seen. The same tasks always get the same answers. */
export class DemoTaskAnswers {
  /** places among the marked tasks, and among the others, where it is wrong */
  private static readonly WRONG_MARKED = [4, 19]
  private static readonly WRONG_OTHER = [11, 52]
  private static readonly UNSURE_EVERY = 17

  /** one answer per task, in the order given */
  static of(refs: TaskRef[], marks: TaskMark[], inputOf: (ref: TaskRef) => TaskJudgeInput): TaskJudgeResult[] {
    const marked = new Map(marks.map((m, i) => [taskIdOf(m.input), { mark: m.mark, at: i }]))
    let others = 0
    return refs.map((ref, i) => {
      const own = marked.get(taskIdOf(ref))
      const verdict = own !== undefined
        ? DemoTaskAnswers.WRONG_MARKED.includes(own.at) ? OTHER[own.mark] : own.mark
        : DemoTaskAnswers.unmarked(DemoMarks.logs(ref), others++)
      return { verdict, evidenceStepId: verdict === 'unsure' ? null : inputOf(ref).steps.at(-1)!.id, reason: REASONS[verdict], tokens: 1_300 + (i % 4) * 30 }
    })
  }

  private static unmarked(logs: TaskVerdict, at: number): TaskVerdict {
    // a task the logs cannot decide gets an answer: that is what the judge is for
    if (logs === 'unsure' || DemoTaskAnswers.WRONG_OTHER.includes(at)) return OTHER[logs]
    return at % DemoTaskAnswers.UNSURE_EVERY === DemoTaskAnswers.UNSURE_EVERY - 1 ? 'unsure' : logs
  }
}
