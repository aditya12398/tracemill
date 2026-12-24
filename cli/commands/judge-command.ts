import { JudgeSettingsReader, type JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { BackgroundJudge } from '../judge/background-judge'
import { ReportJudge } from '../judge/report-judge'
import { JudgeLock } from '../judge/judge-lock'
import type { CandidateSource } from '../judge/candidate-source'
import { FileJudgeSampleStore } from '../judge/file-judge-sample-store'
import { JudgeChooser, type JudgeChoice } from '../judge/judge-chooser'
import { JudgeGate } from '../judge/judge-gate'
import { JudgeMarker } from '../judge/judge-marker'
import { JudgeRubric } from '../judge/judge-rubric'
import { JudgeStanding } from '../judge/judge-standing'
import { SAMPLE_TARGET } from '../judge/judge-sample'
import type { JudgeRow, JudgeStore } from '../judge/judge-store'
import { FileTaskMarkStore } from '../judge/file-task-mark-store'
import { SqliteTaskCandidateSource } from '../judge/sqlite-task-candidate-source'
import { TaskMarker } from '../judge/task-marker'
import { JudgeTester } from '../judge/judge-tester'
import { JudgeText } from '../judge/judge-text'
import { JudgeUnavailable } from '../judge/judge-unavailable'
import { FailureReporter } from '../monitoring/failure-reporter'
import { SqliteCandidateSource } from '../judge/sqlite-candidate-source'
import { SqliteStepHarness } from '../judge/sqlite-step-harness'
import { SqliteJudgeStore } from '../judge/sqlite-judge-store'
import type { CliEnv } from './cli-env'
import { JudgeTaskTest } from './judge-task-test'

export interface JudgeCommandDeps { chooser?: Pick<JudgeChooser, 'choose'>; source?: CandidateSource; openStore?: () => JudgeStore }

const USAGE = 'usage: judge mark | judge test | judge show | judge run [project] | judge mark --tasks [task id] | judge test --tasks'
const message = (e: unknown): string => JudgeText.clean(e instanceof Error ? e.message : String(e), 400)

/** `judge mark | test | show`: the steps and tasks the user marked, and the judge's score on them */
export class JudgeCommand {
  static async run(args: string[], env: CliEnv, deps: JudgeCommandDeps = {}): Promise<number> {
    const sub = args[0]
    if (sub !== 'mark' && sub !== 'test' && sub !== 'show' && sub !== 'run') {
      env.err(USAGE)
      return 2
    }
    const onTasks = (sub === 'mark' || sub === 'test') && args[1] === '--tasks'
    // a mistyped option must not start another test than the one asked for
    if ((sub === 'mark' || sub === 'test') && args.length > (onTasks ? (sub === 'mark' ? 3 : 2) : 1)) {
      env.err(USAGE)
      return 2
    }
    const dbPath = `${env.pipelineDir}/trajectories.db`
    if (sub === 'run') return JudgeCommand.background(env, dbPath, args[1], deps)
    const samples = new FileJudgeSampleStore(env.files, `${env.pipelineDir}/judge-samples.json`)
    if (sub === 'mark' && onTasks) return JudgeCommand.markTasks(env, dbPath, args[2])
    if (sub === 'mark') return JudgeCommand.mark(env, samples, deps.source ?? new SqliteCandidateSource(dbPath))
    const settings = await JudgeCommand.settings(env)
    const chooser = deps.chooser ?? new JudgeChooser()
    if (sub === 'show') return JudgeCommand.show(env, dbPath, await chooser.choose(settings), deps)
    if (onTasks) return new JudgeTaskTest(env, dbPath, chooser, deps.openStore?.() ?? new SqliteJudgeStore()).run(settings)
    return JudgeCommand.test(env, dbPath, samples, chooser, settings, deps)
  }

  /** judges every step without a cached answer, with no time limit; this is what a report build starts in the background */
  private static async background(env: CliEnv, dbPath: string, caseName: string | undefined, deps: JudgeCommandDeps): Promise<number> {
    if (caseName === undefined || caseName === '') {
      env.err('usage: judge run <project>')
      return 2
    }
    const lock = new JudgeLock(JudgeLock.pathFor(env.pipelineDir, caseName))
    const reporter = new FailureReporter(env.pipelineDir, env.now)
    let result
    try {
      result = await new BackgroundJudge({ lock, chooser: deps.chooser }).run(dbPath, caseName, await JudgeCommand.settings(env))
    } catch (e) {
      await reporter.report('judge', e)
      throw e
    }
    if (!result.ran) {
      env.out(`Nothing judged: ${result.why}.`)
      return 0
    }
    const r = result.report
    const t = result.tasks
    if (r.judged + (t?.judged ?? 0) > 0) await reporter.clear('judge')
    else if (r.skipped > 0 && (r.stopped === 'none' || r.stopped === 'unavailable')) await reporter.report('judge', new Error('no step could be judged'))
    if (t === null) env.out('Tasks were not judged: the database needs migration. Run: tracemill migrate')
    else env.out(`Judged ${t.judged} tasks (${t.cached} already answered, ${t.skipped} left). Tokens used: ${t.tokensUsed}.`)
    if (t?.notice) env.out(t.notice)
    env.out(`Judged ${r.judged} steps (${r.cached} already answered, ${r.skipped} left). Tokens used: ${r.tokensUsed}.`)
    if (result.held > 0) {
      const settings = await JudgeCommand.settings(env)
      env.out(ReportJudge.heldNotice(result.held, settings, caseName))
    }
    if (r.notice) env.out(r.notice)
    return 0
  }

  private static async mark(env: CliEnv, samples: FileJudgeSampleStore, source: CandidateSource): Promise<number> {
    if (env.readLine === undefined) {
      env.err('judge mark needs a terminal: run it yourself, not from a script')
      return 2
    }
    try {
      await new JudgeMarker(samples, source, { out: env.out, readLine: env.readLine, now: env.now }).run()
      return 0
    } catch (e) {
      env.err(message(e))
      return 1
    }
  }

  private static async markTasks(env: CliEnv, dbPath: string, id: string | undefined): Promise<number> {
    if (env.readLine === undefined) {
      env.err('judge mark needs a terminal: run it yourself, not from a script')
      return 2
    }
    try {
      const store = new FileTaskMarkStore(env.files, FileTaskMarkStore.pathFor(env.pipelineDir))
      const marker = new TaskMarker(store, new SqliteTaskCandidateSource(dbPath), { out: env.out, readLine: env.readLine, now: env.now })
      if (id === undefined) await marker.run()
      else if (!(await marker.one(id))) {
        env.err(`No ended task with the id ${JudgeText.clean(id)}.`)
        return 1
      }
      return 0
    } catch (e) {
      env.err(message(e))
      return 1
    }
  }

  private static async test(env: CliEnv, dbPath: string, samples: FileJudgeSampleStore, chooser: Pick<JudgeChooser, 'choose'>, settings: JudgeSettings, deps: JudgeCommandDeps): Promise<number> {
    let list
    try {
      list = await samples.load()
    } catch (e) {
      env.err(message(e))
      return 1
    }
    if (list.length === 0) {
      env.err('No marked steps yet. Run: tracemill judge mark')
      return 2
    }
    const choice = await chooser.choose(settings)
    const judge = choice.judge
    if (judge === null) {
      env.err(`No working judge: ${choice.reason}. Nothing was tested.`)
      return 1
    }
    const store = deps.openStore?.() ?? new SqliteJudgeStore()
    try {
      store.open(dbPath)
    } catch (e) {
      env.err(message(e))
      return 1
    }
    try {
      // a marked step is recorded work, so the same gate as every judge run decides what may be sent; the marks file does not say who recorded it
      const gate = JudgeGate.split(new SqliteStepHarness(dbPath).of(list), settings)
      if (gate.held.length > 0) env.out(JudgeGate.heldMarksNotice(gate.held.length, 'step', settings))
      if (gate.send.length === 0) {
        env.err('No marked step may be sent to this judge. Nothing was tested.')
        return 1
      }
      let report
      try {
        report = await new JudgeTester(judge).run(gate.send)
      } catch (e) {
        if (!(e instanceof JudgeUnavailable)) throw e
        env.err(`The judge could not be reached: ${message(e)}. Nothing was stored.`)
        return 1
      }
      store.saveJudge({ id: judge.id, kind: judge.kind, name: judge.name, licence: judge.licence, runs_where: judge.runsWhere, rubric_version: JudgeRubric.VERSION })
      store.recordTest(judge.id, JudgeRubric.VERSION, report.right, report.of)
      let line = `Judge ${judge.name}: ${report.right} of ${report.of} right on the steps you marked (rubric v${JudgeRubric.VERSION}). Tokens used: ${report.tokens}.`
      if (gate.held.length > 0 && report.of < SAMPLE_TARGET) line += ` Only ${report.of} of ${SAMPLE_TARGET} could be used; a full test needs ${SAMPLE_TARGET}.`
      else if (report.of < SAMPLE_TARGET) line += ` Only ${report.of} of 30 are marked; mark the rest for a full test.`
      if (report.failed > 0) line += ` ${report.failed} steps could not be judged and count as wrong.`
      env.out(line)
      const standing = JudgeStanding.of({ id: judge.id, kind: judge.kind, name: judge.name, licence: judge.licence, runs_where: judge.runsWhere, rubric_version: JudgeRubric.VERSION, tested_right: report.right, tested_of: report.of })
      env.out(standing === 'passed' ? 'It passed, so its answers now count toward Quality.' : 'It needs 29 of 30, so its answers are shown but do not count toward Quality.')
      for (const w of report.wrong) env.out(`wrong: ${w.id.slice(0, 12)} expected ${w.expected}, judge said ${w.got}: ${w.reason}`)
      return 0
    } catch (e) {
      env.err(message(e))
      return 1
    } finally {
      store.close()
    }
  }

  private static async show(env: CliEnv, dbPath: string, choice: JudgeChoice, deps: JudgeCommandDeps): Promise<number> {
    const judge = choice.judge
    if (judge === null) {
      env.out(`Judge: none (${choice.reason}). The AI-judged parts of the score are left out.`)
      return 0
    }
    env.out(`Judge: ${judge.name} (${choice.reason})`)
    env.out(`Runs: ${judge.runsWhere}`)
    env.out(`Licence: ${judge.licence}`)
    let row: JudgeRow | null = null
    const store = deps.openStore?.() ?? new SqliteJudgeStore()
    try {
      store.open(dbPath)
      row = store.judgeRow(judge.id)
    } catch {
      row = null
    } finally {
      store.close()
    }
    const v = JudgeRubric.VERSION
    if (row !== null && row.tested_right !== null && row.tested_of !== null && row.rubric_version === v) {
      env.out(`Tested: ${row.tested_right} of ${row.tested_of} steps you marked (rubric v${v})`)
    } else if (row !== null && row.rubric_version !== v) {
      env.out(`Not tested yet (the rubric changed from v${row.rubric_version} to v${v}; run judge test)`)
    } else {
      env.out('Not tested yet')
    }
    env.out(JudgeTaskTest.line(row))
    return 0
  }

  static async settings(env: CliEnv): Promise<JudgeSettings> {
    try {
      const text = await env.files.read(`${env.pipelineDir}/process-config.json`)
      if (text !== null) {
        const raw: unknown = JSON.parse(text)
        if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) return JudgeSettingsReader.from((raw as Record<string, unknown>).judge)
      }
    } catch { /* missing or invalid: defaults */ }
    return JudgeSettingsReader.from(undefined)
  }
}
