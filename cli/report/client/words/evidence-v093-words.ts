import { PROBLEMS_WORDS } from './problems-words'

const count = (n: number): string => n.toLocaleString('en-US')
const plural = (n: number, one: string, many: string): string => `${count(n)} ${n === 1 ? one : many}`
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Troubleshoot · Evidence wording. Owned by the evidence page agent. */
export const EVIDENCE_V093_WORDS = {
  question: 'What exactly was flagged?',
  answer: (total: number, top: number, kind: string): string => {
    if (total === 1) return `1 finding, in ${kind}.`
    return top === 1 ? `${count(total)} findings, no two of one kind.` : `${count(total)} findings. ${count(top)} of them are ${kind}.`
  },
  answerBroken: (names: string[]): string => `No findings. Broken: ${names.join(', ')}.`,
  groups: {
    all: 'All',
    blocked: 'Blocked',
    rework: 'Rework',
    loops: 'Repeated failing steps',
    offTrack: 'Off track',
    highCost: 'High cost',
  },
  groupOrder: ['Blocked', 'Rework', 'Repeated failing steps', 'Off track', 'High cost'] as const,
  /** the list's heading for a group, where it says more than the group's label */
  tags: { Deviation: 'Steps out of order' } as Record<string, string>,
  /** how a group is named at the end of the answer */
  inAnswer: {
    Deviation: 'steps taken out of order',
    Blocked: 'blocked calls',
    Rework: 'rework',
    'Repeated failing steps': 'repeated failing steps',
    'Off track': 'off track',
    'High cost': 'high cost',
    'Context break': 'context breaks',
    'User wait': 'waits for you',
    'Idle wait': 'quiet stretches',
    'Rough handoff': 'rough handoffs',
  } as Record<string, string>,
  barLabel: 'Findings by kind',
  barHint: (tag: string, n: number, total: number): string => {
    const share = (100 * n) / total
    return `${tag}: ${count(n)} of ${count(total)} findings, ${share < 1 ? 'under 1' : Math.round(share)}% of all findings.`
  },
  skipped: (from: string, to: string): string => `Skipped from ${from} to ${to}`,
  order: (from: string, to: string): string => `${from} › ${to}`,
  paneRule: 'The rule that caught it',
  paneEvent: 'What was recorded',
  sessionLine: (s: string, time: string): string => `Session ${s} · ${time}`,
  times: (n: number): string => (n === 1 ? 'time' : 'times'),
  timesHint: 'How many findings this rule made.',
  sessions: 'sessions',
  sessionsValue: (hit: number, all: number): string => `${count(hit)} of ${count(all)}`,
  sessionsHint: 'Sessions with at least one of these findings.',
  seeStep: 'See this step in Tasks ›',
  openStory: 'Open its story in Troubleshoot ›',
  moreFinding: 'More about this finding ›',
  findingTitle: 'About this finding',
  paneHelp: 'What would help',
  whatItIs: PROBLEMS_WORDS.findings.whatItIs,
  howComputed: PROBLEMS_WORDS.findings.howComputed,
  eventsBehind: PROBLEMS_WORDS.findings.eventsBehind,
  openInTasks: PROBLEMS_WORDS.findings.openInTasks,
  flagRule: (kind: string, measure: string): string => `Rule: detected ${kind} from recorded process events (${measure}). No model.`,
  blockedLine: (all: number, denied: number, hooks: number, errors: number): string =>
    `${plural(all, 'stopped or failed call', 'stopped or failed calls')}: ${plural(denied, 'permission denial', 'permission denials')}, ${plural(hooks, 'hook block', 'hook blocks')}, ${plural(errors, 'tool error', 'tool errors')}.`,
  /** "4 Dec 09:00" */
  date: (ts: number): string => {
    const d = new Date(ts)
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.toISOString().slice(11, 16)}`
  },
  notRecorded: 'not recorded',
  rulesTag: 'Rules, what each one checks',
  ruleMeta: (held: number, applies: number): string => (applies === 0 ? 'nothing yet' : `${count(held)} of ${count(applies)} held`),
  ruleBroken: (n: number): string => (n === 1 ? 'task broke it' : 'tasks broke it'),
  ruleBrokenHint: 'Tasks where this rule was checked and did not hold.',
  ruleHeld: 'tasks held it',
  ruleHeldHint: 'Tasks where this rule was checked and held, out of those it applies to.',
  ruleChecks: 'What it checks',
  ruleTasks: 'Tasks that broke it',
  ruleNoBreach: 'No task broke this rule in the selected sessions.',
  ruleNoTask: 'Nothing to check yet.',
  howTitle: 'How the rules work',
  howFindings: 'What each kind of finding checks',
  footnote: 'Findings come only from recorded events. The AI check is separate and shown on its own page.',
  nextQuestion: 'Where does it happen?',
  nextLabel: 'Files',
  emptyTitle: 'Nothing flagged.',
  emptyBody: (steps: number): string => `No rule matched any of your ${steps} recorded steps.`,
  emptyBodyBroken: (steps: number): string => `No finding rule matched any of your ${steps} recorded steps.`,
  /** what each flag kind checks, from the meaning text in cli/viewer/client/flags-view.ts (MEANS) */
  flagChecks: {
    rework: 'A stage was left and entered again.',
    loop: 'The same step ran several times in a row.',
    high_cost: 'Much time or many tokens with no change or commit to show.',
    deviation: 'A stage was skipped or taken out of order.',
    context_break: 'The conversation lost or handed over its context.',
    user_wait: 'The work stood still until you answered.',
    idle_wait: 'Nothing happened for a long while.',
    drift: 'The work wandered: a test was changed after it failed, or many steps went by with no edit, commit or passing test.',
    handoff_gap: 'The work right after it was passed to a helper agent, or a helper reported back, failed, was corrected, or read the same files again.',
  } as Record<string, string>,
}
