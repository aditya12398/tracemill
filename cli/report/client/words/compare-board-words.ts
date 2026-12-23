import { Format } from '../../../viewer/client/format'

/** Words of Compare → Before and after (board 5). */
export type CompareRowId = 'time' | 'output' | 'loops' | 'rework' | 'steps' | 'lost' | 'finish' | 'autonomy' | 'quality'

const counts = (a: number, b: number, unit: string): string => `${a} ${a === 1 ? unit.replace(/s$/, '') : unit} against ${b}`

/** the task count a side needs before chance is no longer the first thing to say (as on Compare setups) */
const FIRM_FROM = 20

const signed = (n: number): string => Math.round(n).toLocaleString('en-US')

export const COMPARE_BOARD_WORDS = {
  rowsMeans: 'What each row means',
  rows: {
    time: { label: 'Time per task', hint: 'Active time per task: from your request to the next one, pauses over 10 minutes left out.' },
    output: { label: 'Tokens per task', hint: 'Output tokens per task, averaged over the side. Lower is better.' },
    loops: { label: 'Repeated failing steps', hint: 'Per task: a step that kept failing, 3 runs or more with 2 or more failed. Lower is better.' },
    rework: { label: 'Redone work', hint: 'Per task: returns to an earlier stage before the next commit. Lower is better.' },
    steps: { label: 'Steps per task', hint: 'Logged tool calls per task. Lower is better.' },
    lost: { label: 'Tokens lost', hint: 'Not measured here: tokens are logged per reply, not per step.' },
    finish: { label: 'Tasks finished', hint: 'Share of tasks that ended in a commit, or a passing test after the last failure, with no correction. Higher is better.' },
    autonomy: { label: 'Autonomy', hint: 'Steps for each time you stepped in.' },
    quality: { label: 'Quality', hint: 'How clean the result was, from the score: corrections, reverts and failing final tests. Higher is better.' },
  } as Record<CompareRowId, { label: string; hint: string }>,
  over: (n: number): string => `over ${n.toLocaleString('en-US')} measured ${n === 1 ? 'task' : 'tasks'}`,
  down: 'Should go down',
  up: 'Should go up',
  better: 'better',
  worse: 'worse',
  same: 'no clear change',
  missing: 'not measured',
  thin: (n: number): string => `plus ${n} on too few events`,
  thinHint: 'Changes resting on fewer than 10 events. They are drawn faint and not counted as better or worse.',
  tallyHint: {
    better: 'Rows where B changed the good way by 10% or more.',
    worse: 'Rows where B changed the bad way by 10% or more.',
    same: 'The two sides differ by less than 10%.',
    missing: 'Rows that one side or both did not record.',
  },
  axis: (a: string): string => `B against A: every bar is the change from A, ${a}`,
  lostNote: 'tokens are logged per reply',
  more: (pct: number): string => `${signed(pct)}% more than A`,
  less: (pct: number): string => `${signed(pct)}% less than A`,
  pointsAbove: (n: number): string => `${signed(n)} points above A`,
  pointsBelow: (n: number): string => `${signed(n)} points below A`,
  noneLeft: 'none left',
  fromNone: 'up from none in A',
  sideLine: (date: string, n: number, unit: string): string => `${date}, ${n.toLocaleString('en-US')} ${n === 1 ? unit.replace(/s$/, '') : unit}`,

  /** the answer line: only changes that rest on enough events */
  phrases: {
    loops: ['repeated fewer mistakes', 'repeated more mistakes'],
    output: ['used fewer tokens', 'used more tokens'],
    finish: ['finished more', 'finished less'],
    time: ['took less time', 'took more time'],
    rework: ['redid less work', 'redid more work'],
    autonomy: ['needed you less', 'needed you more'],
    quality: ['came out cleaner', 'came out less clean'],
    steps: ['took fewer steps', 'took more steps'],
  } as Record<Exclude<CompareRowId, 'lost'>, [string, string]>,
  answer(a: string, b: string, good: string[], bad: string[]): string {
    const worse = bad.join(' and ')
    if (good.length && bad.length) return `${b} ${good.join(' and ')}, but ${worse} than ${a}.`
    if (good.length) return `${b} ${good.join(' and ')} than ${a}.`
    if (bad.length) return `${b} ${worse} than ${a}.`
    return `No clear difference between ${a} and ${b}.`
  },

  tabs: { perTask: 'Per task', score: 'Score against tokens' },
  tabsLabel: 'Right pane',
  perTask: {
    note: 'Every dot is one task. The tick is the middle one.',
    none: {
      lost: 'Tokens are logged per reply, so there is no value per task to plot.',
      finish: 'Tasks finished is a share of a side’s tasks, so there is no value per task to plot.',
      autonomy: 'Autonomy pools a side’s steps and step-ins, so there is no value per task to plot.',
      quality: 'Quality is scored for a side as a whole, so there is no value per task to plot.',
    } as Partial<Record<CompareRowId, string>>,
    noTasks: 'No task ids were logged, so there is no value per task to plot.',
    missing: (label: string): string => `${label}: not measured.`,
    notMeasured: (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'task' : 'tasks'} not measured`,
    unit: {
      time: 'of active time',
      output: 'output tokens',
      loops: 'repeated failing steps',
      rework: 'returns to an earlier stage',
      steps: 'steps',
    } as Partial<Record<CompareRowId, string>>,
    dot: (task: string, value: string, unit: string): string => `${task}: ${value} ${unit}.`,
    tick: 'The middle task: half used less, half used more.',
    middle(id: CompareRowId, a: number, b: number, aText: string, bText: string): string {
      const noun: Partial<Record<CompareRowId, string>> = { output: 'tokens', steps: 'steps', loops: 'repeated failing steps', rework: 'redone work', time: 'time' }
      const what = noun[id] ?? ''
      if (a === b) return `The middle task was the same in both: ${aText}.`
      if (a === 0 || b === 0) return `The middle task: ${aText} in A and ${bText} in B.`
      if (b === 2 * a) return `The middle task used twice the ${what} in B.`
      const pct = signed(Math.abs((b - a) / a) * 100)
      return `The middle task used ${pct}% ${b > a ? 'more' : 'less'} ${what} in B than in A.`
    },
    averages: (where: 'bar' | 'row', a: string, b: string): string => `The ${where} on the left compares averages: ${a} and ${b}.`,
  },

  scatter: {
    note: 'Every dot is one session, open if it has under 5 tasks. The arrow goes from A to B.',
    fewer: '← fewer tokens',
    more: 'more tokens →',
    xAxis: 'output tokens per task, log scale',
    xAxisHint: 'Each step to the right multiplies the tokens, so 1k to 2k is as wide as 10k to 20k.',
    above: (usual: number): string => `above your usual score, ${usual} ↑`,
    below: 'below ↓',
    usualHint: 'Your usual score: the middle of your session scores.',
    medianHint: (tokens: number): string => `The middle session: ${Format.thousands(Math.round(tokens))} output tokens a task.`,
    openHint: 'Under 5 tasks, so its score can swing a lot.',
    dot: (name: string, score: number, tokens: number, tasks: number): string =>
      `${name}: score ${score}, ${Format.thousands(Math.round(tokens))} output tokens a task, ${tasks} ${tasks === 1 ? 'task' : 'tasks'}.`,
    reading(scoreDiff: number, tokenPct: number): string {
      const score = scoreDiff === 0 ? 'the same as A' : `${Math.abs(scoreDiff)} ${Math.abs(scoreDiff) === 1 ? 'point' : 'points'} ${scoreDiff < 0 ? 'lower' : 'higher'} than A`
      const tokens = tokenPct === 0 ? 'as many output tokens a task as A' : `${Math.abs(tokenPct).toLocaleString('en-US')}% ${tokenPct > 0 ? 'more' : 'fewer'} output tokens a task than A`
      const way = [scoreDiff < 0 ? 'down' : scoreDiff > 0 ? 'up' : '', tokenPct > 0 ? 'right' : tokenPct < 0 ? 'left' : ''].filter(Boolean).join(' and ')
      return `B scored ${score} and used ${tokens}${way ? `: ${way}` : ''}.`
    },
    notOneSession: 'The arrow shows when A and B are each one session with a score.',
    otherRun: 'A --compare run has no session score in this report, so no arrow is drawn.',
    unfiltered: 'Every session is shown in full: session and stage filters do not apply here.',
    left: (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'session has' : 'sessions have'} no score or no logged tokens, and ${n === 1 ? 'is' : 'are'} not shown.`,
    none: 'No session has both a score and logged tokens: not measured.',
  },

  care: {
    title: 'Read with care',
    noChange: (a: number, b: number, unit: string): string => `${counts(a, b, unit)}, and no change was recorded between them. The work itself may explain this.`,
    other: (a: number, b: number, unit: string): string =>
      `${counts(a, b, unit)}. ${Math.min(a, b) < FIRM_FROM ? 'So few can differ by chance.' : 'The work itself may explain some of the difference.'}`,
  },
} as const
