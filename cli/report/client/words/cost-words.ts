/** Words for Work › Cost, the tokens and time flows. Every figure comes in as an argument; nothing here is typed data. */
export type CostView = 'tokens' | 'time'

/** a pick in each of the three columns: the activity, the failing-step split, the ending */
export type CostPicks = [string | null, string | null, string | null]

const NUMBER_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

const STAGE_NAMES: Record<string, string> = {
  Build: 'building',
  Test: 'testing',
  Fix: 'fixing',
  Explore: 'exploring and planning',
  Ship: 'shipping',
  Review: 'reviewing',
}

const TASK_NODES: Record<string, string> = {
  ok: 'no step kept failing',
  loop: 'a step kept failing',
  fin: 'finished',
  not: 'not finished',
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** the task part of a pick, as words after "tasks" */
function taskPart(picks: CostPicks): string {
  const parts: string[] = []
  if (picks[1] === 'loop') parts.push('where a step kept failing')
  if (picks[1] === 'ok') parts.push('where no step kept failing')
  if (picks[2] === 'not') parts.push(parts.length ? 'and that were not finished' : 'that were not finished')
  if (picks[2] === 'fin') parts.push(parts.length ? 'and that were finished' : 'that were finished')
  return parts.join(' ')
}

export const COST_WORDS = {
  views: [['tokens', 'Tokens'], ['time', 'Time']] as Array<[CostView, string]>,
  switchLabel: 'Show tokens or time',
  emptyTitle: 'Nothing to show yet.',
  emptyBody: (view: CostView): string => view === 'tokens'
    ? 'No output tokens were recorded in this range. They show here once a session logs them.'
    : 'No active time was recorded in this range. It shows here once a session logs more than one step.',

  /** the name of an activity node: a stage, "with you", or small ones joined with "and" */
  stageName: (stage: string): string => {
    if (stage === 'you') return 'with you'
    if (stage === '') return 'no stage'
    return STAGE_NAMES[stage] ?? stage.toLowerCase()
  },
  joinNames: (names: string[]): string => names.join(' and '),
  taskNode: (id: string): string => TASK_NODES[id] ?? id,

  columns: (view: CostView): [string, string, string] => [view === 'tokens' ? 'The agent was' : 'The time went on', 'In tasks where', 'Which ended'],
  clickHint: (view: CostView): string => `Click a name to follow only its ${view === 'tokens' ? 'tokens' : 'time'}`,
  showingOnly: (names: string[]): string => `Showing only: ${names.join(', ')}`,
  showAll: 'Show all ›',
  seeTasks: 'See these tasks ›',
  none: 'none',
  noneHere: (view: CostView): string => (view === 'tokens' ? 'no tokens here' : 'no time here'),
  nodeMeta: (tasks: number, amount: string): string => `${plural(tasks, 'task', 'tasks')} · ${amount}`,
  tokensAmount: (words: string): string => `${words} tokens`,

  /** "Where do my tokens go?", narrowed by the pick */
  question: (view: CostView, picks: CostPicks, activity: string | null): string => {
    const base = view === 'tokens' ? 'Where do my tokens go' : 'Where does my time go'
    const parts: string[] = []
    if (activity) parts.push(activity === 'with you' ? 'with you' : `while the agent was ${activity}`)
    const tp = taskPart(picks)
    if (tp) parts.push(`in tasks ${tp}`)
    return parts.length ? `${base}, ${parts.join(', ')}?` : `${base}?`
  },

  /** short form of the pick for the numbers' labels: "in unfinished tasks", "while testing" */
  scope: (picks: CostPicks, activity: string | null): string => {
    const parts: string[] = []
    if (picks[1] || picks[2]) {
      const adj = picks[2] === 'not' ? 'unfinished ' : picks[2] === 'fin' ? 'finished ' : ''
      const where = picks[1] === 'loop' ? ' where a step kept failing' : picks[1] === 'ok' ? ' where no step kept failing' : ''
      parts.push(`in ${adj}tasks${where}`)
    }
    if (activity) parts.push(activity === 'with you' ? 'with you' : `while ${activity}`)
    return parts.join(', ')
  },

  /** "tasks not finished", "tasks where a step kept failing, with any testing" */
  tasksLabel: (view: CostView, picks: CostPicks, activity: string | null): string => {
    const parts: string[] = []
    if (picks[1] === 'loop') parts.push('where a step kept failing')
    if (picks[1] === 'ok') parts.push('where no step kept failing')
    if (picks[2] === 'not') parts.push('not finished')
    if (picks[2] === 'fin') parts.push('finished')
    if (activity) parts.push(activity === 'with you' ? 'with time with you' : view === 'tokens' ? `with tokens while ${activity}` : `with time while ${activity}`)
    return `tasks ${parts.join(', ')}`
  },

  /** "One in five tokens went into tasks that were not finished." */
  tokensHeadline: (notShare: number, pct: string): string => {
    if (notShare <= 0) return 'No output tokens went into tasks that were not finished.'
    for (let n = 2; n < NUMBER_WORDS.length; n++) {
      if (Math.abs(notShare - 1 / n) < 0.01) return `One in ${NUMBER_WORDS[n]} tokens went into tasks that were not finished.`
    }
    return `${pct} of output tokens went into tasks that were not finished.`
  },
  timeHeadline: (failShare: number, pct: string): string => failShare <= 0
    ? 'No active time went into tasks where a step kept failing.'
    : `${pct} of active time went into tasks where a step kept failing.`,

  pickedNothing: (view: CostView): string => (view === 'tokens' ? 'No tokens went this way.' : 'No active time went this way.'),
  /** picked, tokens: the share of the largest task */
  oneTaskUsed: (pct: string, scope: string): string => `One task used ${pct} of the tokens${scope ? ` ${scope}` : ' here'}.`,
  largestOf: (pct: string, tasks: number): string => `The largest of these ${plural(tasks, 'task', 'tasks')} used ${pct} of their tokens.`,
  /** picked, time: the typical picked task against the typical other task */
  typicalRatio: (ratio: number, pct: (share: number) => string): string => {
    if (ratio >= 1.9) {
      const n = Math.round(ratio)
      return `The typical one took ${n === 2 ? 'twice' : `${NUMBER_WORDS[n] ?? n.toLocaleString('en-US')} times`} as long as other tasks.`
    }
    if (ratio > 1.15) return `The typical one took ${pct(ratio - 1)} longer than other tasks.`
    if (ratio >= 0.87) return 'The typical one took about as long as other tasks.'
    return `The typical one took ${pct(1 - ratio)} less time than other tasks.`
  },
  shareOfActive: (pct: string, scope: string): string => `${pct} of active time went ${scope || 'here'}.`,

  numbers: {
    tokensAll: 'output tokens in all',
    tokensAllHint: 'Output tokens the agent wrote in this range: its replies, code and tool calls.',
    usedBy: (k: number, n: number): string => `of them used by ${k.toLocaleString('en-US')} of the ${n.toLocaleString('en-US')} tasks`,
    usedByHint: 'The fewest tasks that together used a third or more of all output tokens.',
    perFinished: 'tokens per finished task; lost tokens not measured',
    perFinishedNone: 'tokens per finished task; no task was finished',
    perFinishedHint: 'All output tokens divided by finished tasks. Lost tokens are not measured.',
    median: 'tokens in the middle task (the median)',
    medianHint: 'The middle task, when all that logged tokens are sorted by them.',

    pickedTokens: (scope: string): string => `output tokens ${scope}`,
    pickedTokensHint: 'Output tokens that pass through every name you picked.',
    ofAllTokens: 'of all output tokens; lost tokens not measured',
    ofAllTokensHint: 'These tokens as a share of all output tokens in this range.',
    countOf: (k: number, n: number): string => `${k.toLocaleString('en-US')} of ${n.toLocaleString('en-US')}`,
    countHint: 'Tasks that went this way, out of all tasks in this range.',
    pickedMedian: 'tokens in the middle one (the median)',
    pickedMedianHint: 'The middle of these tasks, when those that logged tokens are sorted by them.',

    activeAll: (days: number): string => `active time, on ${plural(days, 'day', 'days')}`,
    activeAllHint: (idleMin: number): string => `Time from your request to the next one, pauses over ${idleMin} minutes left out. Same count as Compare.`,
    agent: (pct: string): string => `the agent working, ${pct} of active time`,
    agentHint: 'Active time while the agent’s own step was the last thing logged.',
    you: (pct: string): string => `with you, ${pct} of active time`,
    youHint: 'Active time from a message or answer of yours to the agent’s next step.',
    pauses: (n: number, idleMin: number): string => `${plural(n, 'pause', 'pauses')} over ${idleMin} minutes, left out`,
    noPauses: (idleMin: number): string => `no pauses over ${idleMin} minutes`,
    pausesHint: (idleMin: number): string => `Gaps over ${idleMin} minutes inside a request. Not counted as active time.`,

    pickedTime: (scope: string): string => `active time ${scope}`,
    pickedTimeHint: 'Active time that passes through every name you picked.',
    ofAllActive: 'of all active time',
    ofAllActiveHint: 'This time as a share of all active time in this range.',
    typical: (others: string | null): string => `in the typical one (the median)${others ? `; others ${others}` : ''}`,
    typicalHint: 'The middle task: half took less active time, half took more.',
  },

  /** the line under the chart */
  oneTaskNote: (name: string, pct: string, view: CostView): string =>
    `One task, “${name}”, is ${pct} of the ${view === 'tokens' ? 'tokens' : 'active time'} in unfinished tasks. `,
  notWasted: 'Not finished does not mean wasted.',

  /** hover lines, from the board's hover-lines.md */
  hover: {
    base: (picked: boolean): string => (picked ? 'what you picked' : 'all'),
    activity: (view: CostView, name: string, amount: string, pct: string, base: string): string => view === 'tokens'
      ? `Output tokens written while the agent was ${name}: ${amount}, ${pct} of ${base}.`
      : name === 'with you'
        ? `Active time from a message or answer of yours to the agent’s next step: ${amount}, ${pct} of ${base}.`
        : `Active time while the last agent step was ${name}: ${amount}, ${pct} of ${base}.`,
    toOk: (name: string, amount: string, pct: string): string => `${cap(name)}, in tasks where no step kept failing: ${amount}, ${pct}.`,
    toLoop: (name: string, amount: string, pct: string): string => `${cap(name)}, in tasks where a step kept failing: ${amount}, ${pct}. Not all of it was lost.`,
    ok: (n: number): string => `${plural(n, 'task', 'tasks')} where no step failed and was tried again and again.`,
    loop: (n: number, runs: number, fails: number): string => `${plural(n, 'task', 'tasks')} where the same step ran at least ${runs} times and failed at least ${fails === 2 ? 'twice' : `${fails} times`}.`,
    okFin: (amount: string, pct: string): string => `No step kept failing and the task was finished: ${amount}, ${pct}.`,
    okNot: (amount: string, pct: string): string => `No step kept failing, but the task was not finished: ${amount}, ${pct}.`,
    loopFin: (amount: string, pct: string): string => `A step kept failing, but the task was finished: ${amount}, ${pct}.`,
    loopNot: (amount: string, pct: string): string => `A step kept failing and the task was not finished: ${amount}, ${pct}.`,
    fin: (view: CostView): string => view === 'time'
      ? 'Ended in a commit or passing test, with no correction from you.'
      : 'The task ended in a commit, or a passing test after the last failure, with no correction from you.',
    not: (view: CostView): string => view === 'time'
      ? 'Did not end in a commit or passing test, or you corrected it.'
      : 'No commit or passing test after the last failure, or you corrected it. It does not mean wasted.',
  },

  /** the side panel */
  breakdown: {
    title: 'By agent and model',
    agents: 'By agent',
    models: 'By model',
    mainAgent: 'Main agent',
    unrecorded: 'Not recorded',
    headers: (title: string): string[] => [title === 'By agent' ? 'Agent' : 'Model', 'Output tokens', 'Share of all output tokens'],
    notMeasured: 'Not measured: the logs hold no output tokens for this range.',
    costly: 'Costly steps',
    output: (n: string): string => `${n} output tokens`,
    tokensMissing: 'output tokens not measured',
    reply: 'a reply',
    openFindings: 'See the costly findings in Evidence ›',
  },

  table: {
    caption: (view: CostView): string => `Every flow in the chart, ${view === 'tokens' ? 'in output tokens' : 'in active time'}`,
    headers: ['From', 'To', 'Amount', 'Share of all'] as const,
  },
}
