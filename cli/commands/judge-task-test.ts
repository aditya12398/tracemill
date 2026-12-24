import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { FileTaskMarkStore } from '../judge/file-task-mark-store'
import type { JudgeAdapter } from '../judge/judge-adapter'
import type { JudgeChooser } from '../judge/judge-chooser'
import { JudgeGate } from '../judge/judge-gate'
import { JudgeRubric } from '../judge/judge-rubric'
import { JudgeStanding } from '../judge/judge-standing'
import type { JudgeRow, JudgeStore } from '../judge/judge-store'
import { JudgeText } from '../judge/judge-text'
import { JudgeUnavailable } from '../judge/judge-unavailable'
import type { TaskJudgmentStore } from '../judge/task-judgment-store'
import { TASK_MARK_TARGET, type TaskMark } from '../judge/task-mark'
import { TaskMarker } from '../judge/task-marker'
import { TaskRubric } from '../judge/task-rubric'
import { TaskTester } from '../judge/task-tester'
import { WilsonRange } from '../judge/wilson-range'
import type { CliEnv } from './cli-env'

const message = (e: unknown): string => JudgeText.clean(e instanceof Error ? e.message : String(e), 400)

/** `judge test --tasks`: the judge's answers against the user's own marks on whole tasks */
export class JudgeTaskTest {
  constructor(private readonly env: CliEnv, private readonly dbPath: string, private readonly chooser: Pick<JudgeChooser, 'choose'>, private readonly store: JudgeStore) {}

  async run(settings: JudgeSettings): Promise<number> {
    const { env } = this
    let marks: TaskMark[]
    try {
      marks = TaskMarker.sure(await new FileTaskMarkStore(env.files, FileTaskMarkStore.pathFor(env.pipelineDir)).load())
    } catch (e) {
      env.err(message(e))
      return 1
    }
    if (marks.length === 0) {
      env.err('No tasks marked done or not done yet. Run: tracemill judge mark --tasks')
      return 2
    }
    const choice = await this.chooser.choose(settings)
    if (choice.judge === null) {
      env.err(`No working judge: ${choice.reason}. Nothing was tested.`)
      return 1
    }
    // the marks hold recorded work, so the same gate as every judge run decides what may be sent
    const gate = JudgeGate.split(marks, settings)
    if (gate.held.length > 0) env.out(JudgeGate.heldMarksNotice(gate.held.length, 'task', settings))
    if (gate.send.length === 0) {
      env.err('No marked task may be sent to this judge. Nothing was tested.')
      return 1
    }
    try {
      this.store.open(this.dbPath)
      if (this.store.tasks === null) throw new Error('database needs migration: run migrate')
      return await this.test(choice.judge, gate.send, this.store.tasks)
    } catch (e) {
      env.err(e instanceof JudgeUnavailable ? `The judge could not be reached: ${message(e)}. Nothing was stored.` : message(e))
      return 1
    } finally {
      this.store.close()
    }
  }

  /** the line `judge show` prints about this test */
  static line(row: JudgeRow | null): string {
    const standing = JudgeStanding.ofTasks(row)
    if (row?.task_tested_right == null || !row.task_tested_of) return 'Tested on tasks: not yet (run judge mark --tasks, then judge test --tasks)'
    if (row.task_rubric_version !== TaskRubric.VERSION) return `Tested on tasks: not yet (the task rubric changed from v${row.task_rubric_version} to v${TaskRubric.VERSION}; run judge test --tasks)`
    const word = standing === 'passed' ? 'passed' : standing === 'failed' ? `not passed, it needs ${JudgeStanding.TASK_PASS} of ${TASK_MARK_TARGET}` : `not a full test, it needs ${TASK_MARK_TARGET} marked tasks, at least one in five done and one in five not done`
    return `Tested on tasks: ${row.task_tested_right} of ${row.task_tested_of} tasks you marked (task rubric v${TaskRubric.VERSION}), ${WilsonRange.text(row.task_tested_right, row.task_tested_of)} right at 95% confidence: ${word}`
  }

  private async test(judge: JudgeAdapter, marks: TaskMark[], tasks: TaskJudgmentStore): Promise<number> {
    const { env } = this
    const few = TaskMarker.few(marks)
    const r = await new TaskTester(judge).run(marks)
    this.store.saveJudge({ id: judge.id, kind: judge.kind, name: judge.name, licence: judge.licence, runs_where: judge.runsWhere, rubric_version: JudgeRubric.VERSION })
    tasks.recordTest(judge.id, TaskRubric.VERSION, r.right, r.of, few)
    env.out(`Judge ${judge.name}: ${r.right} of ${r.of} right on the tasks you marked (task rubric v${TaskRubric.VERSION}), ${WilsonRange.text(r.right, r.of)} right at 95% confidence. Tokens used: ${r.tokens}.`)
    if (r.failed > 0) env.out(`${r.failed} tasks could not be judged and count as wrong.`)
    const standing = JudgeStanding.ofTasks(this.store.judgeRow(judge.id))
    if (standing === 'passed') env.out('It passed, so its answers now count toward Success, for tasks that neither your marks nor the logs settle.')
    else if (standing === 'failed') env.out(`It needs ${JudgeStanding.TASK_PASS} of ${TASK_MARK_TARGET} (or the same share of more) to pass.`)
    else if (r.of >= TASK_MARK_TARGET) env.out(`Not a full test: only ${few} of the marks have the rarer answer, and it needs at least ${JudgeStanding.each(r.of)} done and ${JudgeStanding.each(r.of)} not done in ${r.of} (one in five of each). Without them a judge that always says the same would pass.`)
    else env.out(`Only ${r.of} of ${TASK_MARK_TARGET} tasks could be used; a full test needs ${TASK_MARK_TARGET}.`)
    for (const w of r.wrong) env.out(`wrong: ${w.id} you said ${w.expected}, judge said ${w.got}: ${w.reason}`)
    return 0
  }
}
