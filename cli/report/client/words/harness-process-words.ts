/** Wording for Harness · How it works now. */
export const HARNESS_PROCESS_WORDS = {
  question: 'What changed in how it works?',
  howTitle: 'How this is worked out',
  fallbackHeadline: 'Here is the same work, before and after.',
  soonBody: 'This page will show how your agent worked before any fixes and how it works today, side by side.',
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
