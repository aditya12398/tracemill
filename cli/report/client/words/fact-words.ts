import type { Fact, FactId } from '../../facts/fact'

type Facts = ReadonlyMap<FactId, Fact>

const one = (f: Facts, id: FactId): boolean => f.get(id)?.value === 1
const has = (f: Facts, id: FactId): boolean => f.get(id) !== undefined && f.get(id)!.value !== null

/**
 * Sentence templates for every figure that comes from a fact. {id} is filled by FactTemplate.
 * Each share names its base: "of the agent's step time" (flow) or "of all time, waiting included" (cost).
 */
export class FactWords {
  static readonly STEP_TIME = "of the agent's step time"
  /** the one rule for finished, said wherever a finished count is shown */
  /** the one definition of finished every page shows (FinishedTasks, TaskProfiler.steps): a corrected task never finishes */
  static readonly FINISHED_RULE = 'the task ended in a commit, or a test passed after its last failure, and you did not correct it.'
  /** the score's own rule for the tasks it averages (cli/score/sqlite-measure-source.ts: a verified end, or MIN_REAL_STEPS tool calls) */
  static readonly SCORED_RULE = `A scored task finished (${FactWords.FINISHED_RULE.replace(/\.$/, '')}) or ran at least 3 tool calls.`
  static readonly ALL_TIME = 'of logged time, waiting for you included'

  /** "26 tasks in 6 sessions · 9% of tool calls failed · 192k output tokens"; a part not measured is left out */
  static overviewMeta(f: Facts): string {
    const parts = [`{tasks.all} ${one(f, 'tasks.all') ? 'task' : 'tasks'} in {sessions.all} ${one(f, 'sessions.all') ? 'session' : 'sessions'}`]
    if (has(f, 'calls.failedPct')) parts.push('{calls.failedPct} of tool calls failed')
    if (has(f, 'tokens.output')) parts.push('{tokens.output} output tokens')
    return parts.join(' · ')
  }

  static loopBiggest(loop: string): string {
    return `The agent's biggest loop is ${loop}, at {time.loopShare} ${FactWords.STEP_TIME}.`
  }

  static loopShare(): string {
    return `{time.loopShare} ${FactWords.STEP_TIME}.`
  }

  static loopBandShare(): string {
    return `{time.loopShare} ${FactWords.STEP_TIME}`
  }

  /** most: the loop takes half the agent's step time or more */
  static loopCalloutTitle(most: boolean): string {
    return most ? `Most of the agent's step time goes to the test loop.` : `The test loop takes {time.loopShare} ${FactWords.STEP_TIME}.`
  }

  /** the loop is the time from a failed test run to the next runs, until one passed */
  static loopCalloutDetail(rounds: number): string {
    return `${rounds} ${rounds === 1 ? 'time' : 'times'}, a failed test run was followed by another run. The share is the time from each failure to the runs after it, until one passed.`
  }

  /** rounds: test runs run again after a failure; with none, no claim about failures */
  static testsSubtitle(rounds: number): string {
    const base = `Running tests takes {time.testsShare} ${FactWords.STEP_TIME}.`
    return rounds > 0 ? `${base} ${rounds} ${rounds === 1 ? 'time' : 'times'}, a failed test run was followed by another run.` : base
  }

  static testsFailed(): string {
    return '{tests.failed} of {tests.runs} test runs failed ({tests.failedPct}).'
  }

  /** with no thinking and no waiting measured, says where the time went instead of two zeros */
  static costHeadline(thinkingPct: number | null = null, waitingPct: number | null = null): string {
    if (thinkingPct === 0 && waitingPct === 0) return 'Almost all the measured time went into the steps themselves.'
    return 'Waiting for you: {time.waitingShare} of logged time. Agent thinking: {time.thinkingShare}.'
  }

  static waitingBody(duration: string): string {
    return `For ${duration}, {time.waitingShare} ${FactWords.ALL_TIME}, the agent waited for your prompt or your answer.`
  }

  static scoreBasedOn(earlyEstimate: boolean, f: Facts): string {
    const noun = one(f, 'tasks.scored') ? 'scored task' : 'scored tasks'
    return earlyEstimate ? `Early estimate: {tasks.scored} ${noun}.` : `Based on {tasks.scored} ${noun}.`
  }

  /** the one-sentence headline of Paths: how many finished, by the one finished rule */
  static pathsHeadline(f: Facts): string {
    return `{tasks.finished} of {tasks.all} ${one(f, 'tasks.all') ? 'task' : 'tasks'} finished.`
  }

  /** under the headline: the five ending groups (the dots below) add up to every task, then the finished rule */
  /** firstTwo: the finished count equals the committed and passed groups, so the words can say so */
  static pathsGroups(passed: number, corrected: number, failing: number, none: number, firstTwo: boolean, f: Facts): string {
    return `Of {tasks.all} ${one(f, 'tasks.all') ? 'task' : 'tasks'}, {tasks.committed} ended in a commit with nothing left failing, ${passed} ended on passing tests with no commit, ${corrected} ${corrected === 1 ? 'was' : 'were'} corrected (you stepped in), ${failing} ended with a failing test or step and ${none} ended with no commit and no test. {tasks.finished} of them finished${firstTwo ? ' (the first two groups)' : ''}: ${FactWords.FINISHED_RULE}`
  }

  static allFindings(f: Facts): string {
    return `See all {findings.total} ${one(f, 'findings.total') ? 'step' : 'steps'} with a problem ›`
  }
}
