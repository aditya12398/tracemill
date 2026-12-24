import { AgreementRun, type AgreementReport } from './agreement-run'
import type { JudgeAdapter } from './judge-adapter'
import type { TaskVerdict } from './task-judge-input'
import { taskIdOf, type TaskMark } from './task-mark'

/** runs the marked tasks through a judge and counts agreements; the marks carry their own text, so no database is read */
export class TaskTester {
  constructor(private readonly judge: JudgeAdapter) {}

  async run(marks: TaskMark[]): Promise<AgreementReport<TaskVerdict>> {
    return AgreementRun.over(marks.map((m) => ({ id: taskIdOf(m.input), expected: m.mark, ask: () => this.judge.judgeTask(m.input) })))
  }
}
