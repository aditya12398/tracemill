import type { MarkerIo } from './judge-marker'
import { JudgeStanding } from './judge-standing'
import { JudgeText } from './judge-text'
import type { TaskCandidate, TaskCandidateSource } from './task-candidate-source'
import type { TaskVerdict } from './task-judge-input'
import { TASK_MARK_TARGET, taskIdOf, type TaskMark } from './task-mark'
import type { TaskMarkStore } from './task-mark-store'
import { TaskRubric } from './task-rubric'

const ANSWERS: Record<string, TaskVerdict> = { d: 'done', n: 'not_done', u: 'unsure' }
const WORDS: Record<TaskVerdict, string> = { done: 'done', not_done: 'not done', unsure: 'unsure' }
const MAX_WRONG = 3
const BATCH = 10
type Answer = TaskVerdict | 'skip' | 'quit'

/** the user marks real tasks as done or not; every answer is saved at once */
export class TaskMarker {
  constructor(private readonly store: TaskMarkStore, private readonly source: TaskCandidateSource, private readonly io: MarkerIo) {}

  /** the marks whose answer is sure: a judge is tested on these */
  static sure(marks: TaskMark[]): TaskMark[] {
    return marks.filter((m) => m.mark !== 'unsure')
  }

  /** how many of the sure marks have the rarer answer */
  static few(marks: TaskMark[]): number {
    const done = marks.filter((m) => m.mark === 'done').length
    return Math.min(done, marks.filter((m) => m.mark === 'not_done').length)
  }

  async run(): Promise<void> {
    const marks = await this.store.load()
    const seen = new Set(marks.map((m) => taskIdOf(m.input)))
    let sure = TaskMarker.sure(marks).length
    const full = sure >= TASK_MARK_TARGET
    this.io.out(`Was the request done? ${sure} of ${TASK_MARK_TARGET} marked done or not done${full ? '; more marks make the test more exact' : ''}. For each task answer: d = done, n = not done, u = unsure, s = skip, q = save and quit. Every answer is saved at once.`)
    for (;;) {
      const list = this.source.candidates(seen, BATCH)
      if (list.length === 0) return this.io.out(`No more tasks to show. ${this.count(sure)}`)
      for (const c of list) {
        this.show(c, null)
        const answer = await this.ask()
        if (answer === 'quit') return this.io.out(`${this.count(sure)} Run judge mark --tasks again to go on.`)
        seen.add(taskIdOf(c.input))
        if (answer === 'skip') continue
        await this.save(c, answer)
        if (answer !== 'unsure') sure++
        if (!full && sure >= TASK_MARK_TARGET) return this.io.out(`${this.count(sure)} ${await this.next()}`)
      }
    }
  }

  /** marks one task by its id, also when it was marked before; false when there is no such task */
  async one(id: string): Promise<boolean> {
    const old = (await this.store.load()).find((m) => taskIdOf(m.input) === id) ?? null
    const c = this.source.find(id) ?? old
    if (c === null) return false
    this.show(c, old)
    const answer = await this.ask()
    if (answer === 'quit' || answer === 'skip') this.io.out('Nothing was changed.')
    else {
      await this.save(c, answer)
      this.io.out(`Marked ${WORDS[answer]}.`)
    }
    return true
  }

  private async save(c: TaskCandidate, mark: TaskVerdict): Promise<void> {
    await this.store.set({ project: c.project, harness: c.harness, input: c.input, mark, marked_at: this.io.now() })
  }

  /** the end of input and three answers in a row that are none of the letters count as quit */
  private async ask(): Promise<Answer> {
    for (let wrong = 0; wrong < MAX_WRONG; wrong++) {
      const line = await this.io.readLine()
      const a = line === null ? 'q' : line.trim().toLowerCase()
      if (a === 'q') return 'quit'
      if (a === 's') return 'skip'
      if (Object.hasOwn(ANSWERS, a)) return ANSWERS[a]!
      this.io.out('Answer d, n, u, s or q.')
    }
    return 'quit'
  }

  private async next(): Promise<string> {
    const sure = TaskMarker.sure(await this.store.load())
    const few = TaskMarker.few(sure)
    const each = JudgeStanding.each(sure.length)
    if (few >= each) return 'Run: tracemill judge test --tasks'
    return `Only ${few} have the rarer answer; the test needs at least ${each} done and ${each} not done. Run judge mark --tasks again to add some.`
  }

  private count(sure: number): string {
    return `${sure} of ${TASK_MARK_TARGET} marked done or not done.`
  }

  private show(c: TaskCandidate, old: TaskMark | null): void {
    const s = TaskRubric.state(c.input)
    this.io.out([
      '',
      `project: ${JudgeText.clean(c.project)}   task: ${taskIdOf(c.input)}`,
      `request: ${s.request}`,
      `last ${s.steps.length} of ${s.step_count} steps, ${s.failed_steps} failed in all:`,
      ...TaskRubric.lines(c.input),
      `last test run: ${s.last_test_run} | commit made: ${s.commit_made}`,
      ...(old === null ? [] : [`marked before: ${WORDS[old.mark]}`]),
      'Was the request done? [d/n/u/s/q]',
    ].join('\n'))
  }
}
