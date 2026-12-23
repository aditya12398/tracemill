import { FactWords } from './fact-words'
/** Wording for Compare · Cost (v0.9.3). Shared words stay in compare-words.ts. */
export const COST_V093_WORDS = {
  question: 'Where are my tokens and time going?',
  measureLabel: 'Measure:',
  byLabel: 'By:',
  measures: [
    ['time', 'Time'],
    ['output', 'Output tokens'],
    ['calls', 'Calls'],
  ] as Array<[string, string]>,
  byOptions: [
    ['activity', 'Activity'],
    ['stage', 'Stage'],
    ['agent', 'Agent type'],
    ['model', 'Model'],
  ] as Array<[string, string]>,
  measureNoun: { time: 'Time', output: 'Output tokens', calls: 'Calls' } as Record<string, string>,
  byNoun: { activity: 'activity', stage: 'stage', agent: 'agent type', model: 'model' } as Record<string, string>,
  perTaskClause(output: string, change: string): string {
    return ` All output tokens divided by finished tasks: ${output} for each finished task${change}.`
  },
  changeClause(direction: 'down' | 'up', prev: string): string {
    return `, ${direction} from ${prev} last period`
  },
  /** logged time: every step, waiting for you included; pauses: time between steps with nothing logged */
  sub(duration: string, days: number, pauses: string | null = null): string {
    const head = `${duration} of logged time over ${days} ${days === 1 ? 'day' : 'days'}, waiting for you included.`
    return pauses === null ? head : `${head} Another ${pauses} passed between steps with nothing logged; no share counts it.`
  },
  timeSharesNote: 'Shares are of all logged time, waiting for you included.',
  dayTitle: 'Time by day',
  legend: { thinking: 'Agent thinking', waiting: 'Waiting for you', other: 'Other' },
  busiest(day: string, duration: string, emptyDays: number): string {
    const empty = emptyDays === 0 ? '' : ` ${emptyDays} ${emptyDays === 1 ? 'day had' : 'days had'} no sessions.`
    return `Busiest day: ${day}, ${duration} of logged time.${empty}`
  },
  noSessions: 'no sessions',
  dayTip(label: string, thinking: string, waiting: string, other: string): string {
    return `${label}: ${thinking} thinking, ${waiting} waiting, ${other} other.`
  },
  emptyDayTip(label: string): string {
    return `${label}: no sessions.`
  },
  tableToggle: 'Show as a table',
  dayHeaders: ['Day', 'Agent thinking', 'Waiting', 'Other', 'Total'] as const,
  listHeading(measure: string, by: string): string {
    return `${measure} by ${by}, most first`
  },
  activityHeaders: ['Name', 'Value', 'Share'] as const,
  perTaskTitle: 'Cost per finished task',
  perTaskBig(output: string): string {
    return `${output} output tokens`
  },
  lastPeriodLess(prev: string, pct: number): string {
    return `last period ${prev}, ${pct}% less`
  },
  lastPeriodMore(prev: string, pct: number): string {
    return `last period ${prev}, ${pct}% more`
  },
  lastPeriodSame(prev: string): string {
    return `last period ${prev}, about the same`
  },
  notMeasured: 'Not measured: the logs hold no token counts for this period.',
  basedOn(finished: number): string {
    return `All output tokens, unfinished tasks included, divided by the ${finished} finished tasks. Based on ${finished} finished tasks. Finished: ${FactWords.FINISHED_RULE} With fewer than 5 finished tasks this figure is not shown.`
  },
  fewTasks(k: string, tasks: number): string {
    return `Cost per task: ${k} output tokens, all output tokens divided by all ${tasks} ${tasks === 1 ? 'task' : 'tasks'} (fewer than 5 finished tasks). Finished: ${FactWords.FINISHED_RULE}`
  },
  noModelsNote: 'Model names were not recorded for these events.',
  omittedUnrecordedModels(count: number): string {
    return count === 1
      ? '1 event without a recorded model name is not shown as a separate row.'
      : `${count} events without a recorded model name are not shown as a separate row.`
  },
  waitingTitle: 'Waiting for you',
  costlyTitle: 'Costly steps',
  costlyNote: 'a spend pattern in Causes and fixes',
  openCauses: 'Open in Causes and fixes ›',
  tokensOut(n: string): string {
    return `${n} output tokens`
  },
  nextQuestion: 'Did a change help?',
  nextLabel: 'Before and after',
  emptyTitle: 'No sessions in this range.',
  emptyBody: 'Pick a longer range, or run a session and build the report again.',
  unrecordedModel: 'Not recorded',
  waitingLabels: {
    'Prompt/prompt': 'Waiting for your prompt',
    'Ask user/decision': 'Waiting for your answer',
  } as Record<string, string>,
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  dayLabel(day: string, months: readonly string[]): string {
    const [, m, d] = day.split('-')
    return `${Number(d)} ${months[Number(m) - 1]}`
  },
}
