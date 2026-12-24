import type { FactBase, FactId, FactUnit } from './fact'

export interface CatalogueEntry {
  id: FactId
  definition: string
  base: FactBase
  unit: FactUnit
  /** the rule that computes it; bump RULES_VERSION when any rule changes */
  rule: string
  /** the figure template in FactFormat */
  template: 'count' | 'percent' | 'tokens'
}

/** Every figure the report may show. A page cannot show a fact that has no row here. */
export class FactCatalogue {
  /** 2: calls include calls stopped before they ran; step shares leave out waiting for you; findings sum the modes' steps */
  static readonly RULES_VERSION = 2
  static readonly SCHEMA_VERSION = 1

  static readonly ENTRIES: readonly CatalogueEntry[] = [
    { id: 'tasks.all', definition: 'Tasks in the report, finished or not: one per prompt and the work after it.', base: 'allTasks', unit: 'count', rule: 'distinct-task-keys', template: 'count' },
    { id: 'tasks.finished', definition: 'Finished tasks: the task ended in a commit, or a test passed after its last failure.', base: 'finishedTasks', unit: 'count', rule: 'verified-end', template: 'count' },
    { id: 'tasks.scored', definition: 'Tasks the score is based on, from the trajectory database.', base: 'scoredTasks', unit: 'count', rule: 'score-in-scope', template: 'count' },
    { id: 'tasks.committed', definition: 'Tasks that ended in a commit. n is all tasks with a path.', base: 'allTasks', unit: 'count', rule: 'task-endings-committed', template: 'count' },
    { id: 'sessions.all', definition: 'Sessions in the report.', base: 'sessions', unit: 'count', rule: 'distinct-session-ids', template: 'count' },
    { id: 'calls.total', definition: 'Tool calls, and calls stopped or refused before they ran (logged only as friction). See ToolCalls.', base: 'toolCalls', unit: 'count', rule: 'tool-calls-rule', template: 'count' },
    { id: 'calls.failed', definition: 'Calls that failed, stopped calls included.', base: 'toolCalls', unit: 'count', rule: 'tool-calls-failed', template: 'count' },
    { id: 'calls.failedPct', definition: 'Share of tool calls that failed.', base: 'toolCalls', unit: 'percent', rule: 'tool-call-fail-share', template: 'percent' },
    { id: 'tokens.output', definition: 'Output tokens written by the model. Not measured when none were recorded.', base: 'outputTokens', unit: 'tokens', rule: 'sum-output-tokens', template: 'tokens' },
    { id: 'time.loopShare', definition: "Share of the agent's step time (waiting for you left out) from a failed test run to the next runs, until one passed.", base: 'agentStepTime', unit: 'percent', rule: 'flow-loop-band-share', template: 'percent' },
    { id: 'time.testsShare', definition: "Share of the agent's step time (waiting for you left out) spent running tests.", base: 'agentStepTime', unit: 'percent', rule: 'flow-tests-share', template: 'percent' },
    { id: 'time.thinkingShare', definition: 'Share of all time, waiting included, spent on model turns, over the cost window.', base: 'allTime', unit: 'percent', rule: 'cost-thinking-share', template: 'percent' },
    { id: 'time.waitingShare', definition: 'Share of all time the agent waited for you, over the cost window.', base: 'allTime', unit: 'percent', rule: 'cost-waiting-share', template: 'percent' },
    { id: 'tests.runs', definition: 'Test runs.', base: 'testRuns', unit: 'count', rule: 'flow-tests-count', template: 'count' },
    { id: 'tests.failed', definition: 'Test runs that failed.', base: 'testRuns', unit: 'count', rule: 'flow-tests-failed', template: 'count' },
    { id: 'tests.failedPct', definition: 'Share of test runs that failed.', base: 'testRuns', unit: 'percent', rule: 'flow-tests-fail-share', template: 'percent' },
    { id: 'findings.total', definition: 'Steps the rules found a problem on: the sum of every failure mode\'s steps.', base: 'findings', unit: 'count', rule: 'failure-mode-hits', template: 'count' },
    { id: 'judge.checked', definition: 'Steps the judge has answered. Not measured when the judge is off.', base: 'checkedSteps', unit: 'count', rule: 'judge-answers', template: 'count' },
    { id: 'settled.mark', definition: 'Scored tasks whose Success your own mark decided. Not measured when the marks could not be read.', base: 'scoredTasks', unit: 'count', rule: 'settled-by-mark', template: 'count' },
    { id: 'settled.logs', definition: 'Scored tasks whose Success the logs decided (tests, commits, corrections), with no mark of yours.', base: 'scoredTasks', unit: 'count', rule: 'settled-by-logs', template: 'count' },
    { id: 'settled.judge', definition: 'Scored tasks whose Success a judge that passed its test on tasks decided, where neither you nor the logs did.', base: 'scoredTasks', unit: 'count', rule: 'settled-by-judge', template: 'count' },
    { id: 'settled.open', definition: 'Scored tasks nobody could decide. They are left out of Success.', base: 'scoredTasks', unit: 'count', rule: 'settled-by-nobody', template: 'count' },
    { id: 'settled.disagreements', definition: 'Scored tasks on which the judge says otherwise than the mark or the logs that decided them. It never changes the score. Not measured when no task was judged.', base: 'scoredTasks', unit: 'count', rule: 'judge-disagreements', template: 'count' },
  ]

  static entry(id: FactId): CatalogueEntry {
    const found = FactCatalogue.ENTRIES.find((e) => e.id === id)
    if (!found) throw new Error(`no catalogue row for fact ${id}`)
    return found
  }
}
