import type { FileStore } from '../../hooks/process/file-store'
import { JudgeText } from './judge-text'
import type { TaskJudgeInput, TaskJudgeStep } from './task-judge-input'
import { taskIdOf, type TaskMark } from './task-mark'
import type { TaskMarkStore } from './task-mark-store'
import { TaskRubric } from './task-rubric'

const MAX_FILES = 10
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** the user's marks on tasks in one 0600 file; whatever is read back is rebuilt field by field and cleaned */
export class FileTaskMarkStore implements TaskMarkStore {
  constructor(private readonly files: FileStore, private readonly path: string) {}

  static pathFor(pipelineDir: string): string {
    return `${pipelineDir}/task-marks.json`
  }

  async load(): Promise<TaskMark[]> {
    return FileTaskMarkStore.read(await this.files.read(this.path))
  }

  async set(mark: TaskMark): Promise<void> {
    const old = await this.files.read(this.path)
    const all = FileTaskMarkStore.read(old)
    const at = all.findIndex((m) => taskIdOf(m.input) === taskIdOf(mark.input))
    if (at < 0) all.push(mark)
    else all[at] = mark
    const temp = `${this.path}.tmp-${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`
    try {
      await this.files.write(temp, `${JSON.stringify({ version: 1, marks: all }, null, 2)}\n`)
      if (old !== null) await this.files.write(`${this.path}.bak`, old)
      await this.files.rename(temp, this.path)
    } catch (e) {
      await this.files.remove(temp).catch(() => undefined)
      throw e
    }
  }

  private static read(text: string | null): TaskMark[] {
    if (text === null) return []
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw FileTaskMarkStore.invalid('it is not JSON')
    }
    if (!isObj(raw)) throw FileTaskMarkStore.invalid('it is not an object')
    if (raw.version !== 1) throw FileTaskMarkStore.invalid('its version is not 1')
    if (!Array.isArray(raw.marks)) throw FileTaskMarkStore.invalid('marks is not a list')
    const marks = raw.marks.map((m) => FileTaskMarkStore.mark(m))
    if (new Set(marks.map((m) => taskIdOf(m.input))).size !== marks.length) throw FileTaskMarkStore.invalid('a task is marked twice')
    return marks
  }

  private static mark(v: unknown): TaskMark {
    if (!isObj(v)) throw FileTaskMarkStore.invalid('a mark is not an object')
    return {
      project: FileTaskMarkStore.text(v, 'project'), harness: FileTaskMarkStore.text(v, 'harness'), input: FileTaskMarkStore.input(v.input),
      mark: FileTaskMarkStore.oneOf(v.mark, ['done', 'not_done', 'unsure'] as const, 'a mark'), marked_at: FileTaskMarkStore.number(v, 'marked_at'),
    }
  }

  private static input(v: unknown): TaskJudgeInput {
    if (!isObj(v)) throw FileTaskMarkStore.invalid('a mark has no task')
    if (typeof v.committed !== 'boolean') throw FileTaskMarkStore.invalid('a task does not say whether it was committed')
    if (!Array.isArray(v.steps)) throw FileTaskMarkStore.invalid('a task has no list of steps')
    return {
      sessionId: FileTaskMarkStore.text(v, 'sessionId'), taskId: FileTaskMarkStore.text(v, 'taskId'),
      request: FileTaskMarkStore.text(v, 'request'), taskType: FileTaskMarkStore.text(v, 'taskType'),
      stepCount: FileTaskMarkStore.number(v, 'stepCount'), failedSteps: FileTaskMarkStore.number(v, 'failedSteps'),
      tests: FileTaskMarkStore.oneOf(v.tests, ['passed', 'failed', 'none'] as const, 'the last test'), committed: v.committed,
      steps: v.steps.slice(0, TaskRubric.STEPS).map((s) => FileTaskMarkStore.step(s)),
    }
  }

  private static step(v: unknown): TaskJudgeStep {
    if (!isObj(v)) throw FileTaskMarkStore.invalid('a step is not an object')
    if (!Array.isArray(v.files) || v.files.some((f) => typeof f !== 'string')) throw FileTaskMarkStore.invalid('a step has no list of files')
    return {
      id: FileTaskMarkStore.text(v, 'id'), tool: FileTaskMarkStore.text(v, 'tool'), cmd_head: FileTaskMarkStore.text(v, 'cmd_head'), cmd_sub: FileTaskMarkStore.text(v, 'cmd_sub'),
      outcome: FileTaskMarkStore.oneOf(v.outcome, ['ok', 'fail', 'unknown'] as const, 'a step result'),
      files: (v.files as string[]).slice(0, MAX_FILES).map((f) => JudgeText.clean(f)),
    }
  }

  private static text(o: Obj, key: string): string {
    const v = o[key]
    if (typeof v !== 'string') throw FileTaskMarkStore.invalid(`${key} is not text`)
    return JudgeText.clean(v)
  }

  private static number(o: Obj, key: string): number {
    const v = o[key]
    if (typeof v !== 'number' || !Number.isFinite(v)) throw FileTaskMarkStore.invalid(`${key} is not a number`)
    return v
  }

  private static oneOf<T extends string>(v: unknown, allowed: readonly T[], what: string): T {
    const found = allowed.find((a) => a === v)
    if (found === undefined) throw FileTaskMarkStore.invalid(`${what} is not one of ${allowed.join(', ')}`)
    return found
  }

  private static invalid(what: string): Error {
    return new Error(`task-marks.json is not valid: ${what}. Fix or delete it; nothing was changed.`)
  }
}
