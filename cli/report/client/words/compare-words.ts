import { FactWords } from './fact-words'
import { CliCommand } from '../cli-command'
import type { Dimension } from '../../../../hooks/process/analysis/group-comparison'
import type { CostDimension } from '../../../../hooks/process/analysis/cost'

export type CompareRunsMeasure = 'time' | 'output' | 'loops'

export const COMPARE_WORDS = {
  emptyFilters: 'No events match these filters.',
  dash: '—',
  /** a stage where no reply was logged: output tokens are logged on replies, so 0 there is not a measurement */
  notMeasured: 'not measured',
  setups: {
    modeType: 'By problem type',
    modeStage: 'By stage',
    compareLabel: 'Compare',
    sidesLabel: 'Sides',
    onlyLabel: 'Only',
    onlyEverything: 'Everything',
    emptyTasks: 'No tasks to compare.',
    summaryPrefix: 'Detours per task:',
    tooFew: 'too few',
    fewestNote: 'Green marks the fewest detours in a type, only when every side has 20 tasks or more there.',
    hollowNote: 'Hollow bars: fewer than 20 tasks, a rough guide only.',
    hollowTip: 'Fewer than 20 tasks: a rough guide, not a result',
    noVerdictHead: 'Too few tasks yet to say which is better.',
    noVerdict: 'Each side needs 20 tasks, and the sides did different kinds of task.',
    loopsOnlyNote: 'A side with no recorded stages shows no redone work, and its detours count repeated failing steps only, so nothing is marked green.',
    allTypes: 'All types',
    untyped: 'Other work',
    /** task types as people say them; general is what no rule matched */
    types: { bugfix: 'Bug fixes', feature: 'New features', refactor: 'Refactoring', test: 'Tests', docs: 'Docs', ops: 'Setup and ops', design: 'Design', research: 'Research', general: 'Other work' } as Record<string, string>,
    columns: ['Type', '', 'Tasks', 'Finished', 'Finish rate', 'Repeats / task', 'Redone work / task', 'Detours / task', 'Steps to finish'] as const,
    dimensions: [
      ['model', 'Model'],
      ['harness', 'Harness'],
      ['branch', 'Branch'],
      ['group', 'Saved group'],
      ['run', 'Run'],
    ] as Array<[Dimension, string]>,
    onlyDimensions: ['harness', 'model', 'branch', 'run'] as Dimension[],
    caption(loopsOnly: boolean, dim: Dimension, tooFew: number): string {
      const note = loopsOnly ? COMPARE_WORDS.setups.loopsOnlyNote : COMPARE_WORDS.setups.fewestNote
      const noun = dim === 'model' ? 'model' : 'side'
      return `All tasks count, finished or not. ${note} A ${noun} with fewer than ${tooFew} tasks in a type shows “${COMPARE_WORDS.setups.tooFew}”. ${COMPARE_WORDS.setups.hollowNote} Finished: ${FactWords.FINISHED_RULE} Repeats: failed runs of a step that kept failing in its task, per task. Redone work: returns to an earlier stage, per task. Detours: repeats plus returns per task, where a task that has both counts one less, as one stretch of work.`
    },
    showAllTasks(count: number): string {
      return `Show all ${count} tasks`
    },
  },
  runs: {
    /** the measures differ in unit, so each dumbbell row is drawn on its own 0..max scale (BeforeAfterModel) */
    ownScale: 'Each row has its own scale, from 0 to a little past its larger value, so compare the two dots in a row, not lengths across rows.',
    sideA: 'A',
    sideB: 'B',
    caption: 'Each pair is A over B; a shorter bar is better. Green: B is lower than A. Red: B is higher.',
    sectionHeading: 'Where the difference is',
    measureLabel: 'Measure',
    measures: [
      ['time', 'Task time, long pauses left out'],
      ['output', 'Output tokens'],
      ['loops', 'Repeated failing steps'],
    ] as Array<[CompareRunsMeasure, string]>,
    metrics: {
      time: 'Task time, long pauses left out',
      output: 'Output tokens',
      loops: 'Repeated failing steps',
      rework: 'Redone work (returns to an earlier stage)',
    },
    mirrorHeaders: ['◂ A', 'Stage', 'B ▸', 'B against A'] as const,
    notDone: 'not done',
    onlyInA: 'only in A',
    onlyInB: 'only in B',
    theSame: 'the same',
    exactSummary: 'Exact figures: time, output and repeated failing steps for A and B by stage',
    exactHeaders: ['Stage', 'Time A', 'Time B', 'Change', 'Output A', 'Output B', 'Change', 'Repeats A', 'Repeats B', 'Time, A over B'] as const,
    exactLegend: 'Green is lower than run A, red is higher. Stages that exist in only one run show a dash.',
    cannotCompare: 'A and B cannot be compared: run A has no time or tokens recorded.',
    singleSession(caseName: string): string {
      const name = caseName || '<case>'
      return `Pick a second session or run ${CliCommand.of(`view ${name} --compare <other>`)} to compare two runs.`
    },
    sessionCount(n: number): string {
      return n === 1 ? '1 session' : `${n} sessions`
    },
  },
  cost: {
    headline: 'Where the calls, tokens and time went',
    subtitle: 'Totals for the sessions and filters chosen above. Longest first.',
    dimensions: [
      ['activity', 'By activity', 'Activity'],
      ['stage', 'By stage', 'Stage'],
      ['agent_type', 'By agent type', 'Agent type'],
      ['model', 'By model', 'Model'],
    ] as Array<[CostDimension, string, string]>,
    headers: ['Calls', 'Output tokens', 'Time', 'Share of time'] as const,
    waitingLabels: {
      'Prompt/prompt': 'Waiting for your prompt',
      'Ask user/decision': 'Waiting for your answer',
    } as Record<string, string>,
    unrecordedModel: 'Not recorded',
    noModelsNote: 'Model names were not recorded for these events.',
    omittedUnrecordedModels(count: number): string {
      return count === 1
        ? '1 event without a recorded model name is not shown as a separate row.'
        : `${count} events without a recorded model name are not shown as a separate row.`
    },
  },
}
