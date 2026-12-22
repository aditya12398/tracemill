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
  headline(thinkingPct: number, waitingPct: number): string {
    if (thinkingPct === 0 && waitingPct === 0) return 'Almost all the measured time went into the steps themselves.'
    return `Thinking took ${thinkingPct}% of the time and waiting for you ${waitingPct}%.`
  },
  perTaskClause(output: string, change: string): string {
    return ` Each finished task cost ${output} output tokens${change}.`
  },
  changeClause(direction: 'down' | 'up', prev: string): string {
    return `, ${direction} from ${prev} last period`
  },
  sub(duration: string, days: number): string {
    return `${duration} of agent time over ${days} ${days === 1 ? 'day' : 'days'}: the steps themselves, without the pauses between them.`
  },
  dayTitle: 'Time by day',
  legend: { thinking: 'Thinking', waiting: 'Waiting for you', other: 'Other' },
  busiest(day: string, duration: string, emptyDays: number): string {
    const empty = emptyDays === 0 ? '' : ` ${emptyDays} ${emptyDays === 1 ? 'day had' : 'days had'} no sessions.`
    return `Busiest day: ${day}, ${duration} of agent time.${empty}`
  },
  dayTip(label: string, thinking: string, waiting: string, other: string): string {
    return `${label}: ${thinking} thinking, ${waiting} waiting, ${other} other.`
  },
  tableToggle: 'Show as a table',
  dayHeaders: ['Day', 'Thinking', 'Waiting', 'Other', 'Total'] as const,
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
    return `Based on ${finished} finished tasks. Shown from 5. Finished here means a commit, a passing test, or 3 steps or more.`
  },
  fewTasks(k: string): string {
    return `Cost per task: ${k} output tokens (fewer than 5 finished tasks)`
  },
  noModelsNote: 'Model names were not recorded for these events.',
  omittedUnrecordedModels(count: number): string {
    return count === 1
      ? '1 event without a recorded model name is not shown as a separate row.'
      : `${count} events without a recorded model name are not shown as a separate row.`
  },
  waitingTitle: 'Waiting for you',
  waitingBody(duration: string, pct: number): string {
    return `${duration}, ${pct}% of the time, the agent was waiting for your prompt or your answer.`
  },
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
