/** Wording for Harness · How it works now. */
export const HARNESS_PROCESS_WORDS = {
  question: 'What changed in how it works?',
  fallbackHeadline: 'Here is the same work, before and after.',
  emptyTitle: 'Not in this version yet.',
  emptyBody: "This page will compare a run of your agent with no fixes added against today's harness. This version does not make those runs yet.",
  bareAgent: 'the agent with no fixes',
  beforeTitle: 'Agent with no fixes',
  afterTitle: (round: number): string => `Today, after ${round} ${round === 1 ? 'fix round' : 'fix rounds'}`,
  todayTitle: 'Today',
  headline: (loop: string, before: number, after: number): string =>
    `${loop} ${after > before ? 'grew' : 'shrank'} from ${before}% of the time to ${after}%.`,
  sub: (baseline: string): string =>
    `Same boxes in the same places, drawn like the Flow page. Left: ${baseline}. Right: today.`,
  wentAway: 'Loops that went away',
  wentAwayLine: (from: string, to: string, before: number, after: number): string =>
    `${from} → ${to} (${before} times before, ${after} now)`,
  codeNow: (step: string): string => `${step} now runs as code`,
  tableSummary: 'Show as a table',
  tableHead: ['Step', 'Count before', 'Count after', 'Loops before', 'Loops after'],
  nextQuestion: 'Which fixes did this?',
  nextLabel: 'Fixes',
}
