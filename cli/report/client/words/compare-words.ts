import type { Dimension } from '../../../../hooks/process/analysis/group-comparison'
import type { CostDimension } from '../../../../hooks/process/analysis/cost'

export type CompareRunsMeasure = 'time' | 'output' | 'loops'

export const COMPARE_WORDS = {
  emptyFilters: 'No events match these filters.',
  dash: '—',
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
    fewestNote: 'Green marks the fewest detours in a type.',
    loopsOnlyNote: 'A side with no recorded stages shows no rework, and its detours count loops only, so nothing is marked green.',
    allTypes: 'All types',
    untyped: 'Untyped',
    columns: ['Type', '', 'Tasks', 'Finished', 'Finish rate', 'Loops / task', 'Rework / task', 'Detours / task', 'Steps to finish'] as const,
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
      return `All tasks count, finished or not. ${note} A ${noun} with fewer than ${tooFew} tasks in a type shows “${COMPARE_WORDS.setups.tooFew}”. Finished here means a commit or a passing test after the last failure; the score is less strict.`
    },
    showAllTasks(count: number): string {
      return `Show all ${count} tasks`
    },
  },
  runs: {
    sideA: 'A',
    sideB: 'B',
    caption: 'Each pair is A over B; a shorter bar is better. Green: B is lower than A. Red: B is higher.',
    sectionHeading: 'Where the difference is',
    measureLabel: 'Measure',
    measures: [
      ['time', 'Active time'],
      ['output', 'Output tokens'],
      ['loops', 'Loops'],
    ] as Array<[CompareRunsMeasure, string]>,
    metrics: {
      time: 'Active time',
      output: 'Output tokens',
      loops: 'Loops',
      rework: 'Rework rounds',
    },
    mirrorHeaders: ['◂ A', 'Stage', 'B ▸', 'B against A'] as const,
    notDone: 'not done',
    onlyInA: 'only in A',
    onlyInB: 'only in B',
    theSame: 'the same',
    exactSummary: 'Exact figures: time, output and loops for A and B by stage',
    exactHeaders: ['Stage', 'Time A', 'Time B', 'Change', 'Output A', 'Output B', 'Change', 'Loops A', 'Loops B', 'Time, A over B'] as const,
    exactLegend: 'Green is lower than run A, red is higher. Stages that exist in only one run show a dash.',
    cannotCompare: 'A and B cannot be compared: run A has no time or tokens recorded.',
    singleSession(caseName: string): string {
      const name = caseName || '<case>'
      return `Pick a second session or run tracemill view ${name} --compare <other> to compare two runs.`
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
