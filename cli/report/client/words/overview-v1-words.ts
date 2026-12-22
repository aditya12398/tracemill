/** Wording for the Overview v1 rework: question, loop headline, process strip, live AI check. */
export const OVERVIEW_V1_WORDS = {
  question: 'How is my agent doing?',
  meaning: {
    flow: 'The steps the agent takes in order, with arcs where it went back. Built from the recorded events.',
    live: 'The AI check answers so far, one dot per checked step, and whether it has been tested against your marks.',
  },
  loopHeadline(composite: number, loop: string): string {
    return `${composite} out of 100. Most of its time goes to one loop: ${loop}.`
  },
  /** loop phrase when the band covers Edits code, Runs tests and Fixes */
  testLoop: 'test, fix, test again',
  stripTitle: 'What your agent actually does',
  stripSub: 'Every box is one kind of step, left to right in the order work happens. Red arcs: it went back. Thicker means more often.',
  stripAria: 'Process strip: the steps the agent takes, with arcs for going back',
  stepMeta(count: number, avg: string): string {
    return `${count} · ${avg} each`
  },
  stepAria(label: string, count: number, avg: string, sharePct: number, failed: number): string {
    return `${label}: ${count} ${count === 1 ? 'time' : 'times'}, about ${avg} each, ${sharePct}% of the time, ${failed} failed`
  },
  tipBody(count: number, sharePct: number, failed: number): string {
    return `${count} ${count === 1 ? 'time' : 'times'}, ${sharePct}% of the time, ${failed} failed`
  },
  arcLabel(count: number): string {
    return `↺ ${count} ${count === 1 ? 'time' : 'times'}`
  },
  arcLabelShort(count: number): string {
    return `↺ ${count}`
  },
  loopShare(sharePct: number): string {
    return `${sharePct}% of the agent's time.`
  },
  openFlow: 'Open the full flow ›',
  tableSummary: 'Show as a table',
  tableStepHead: ['Step', 'Times', 'Average', 'Time share', 'Failed'],
  tableBackHead: ['Went back from', 'To', 'Times'],
  tableBackTitle: 'Going back',
  live: {
    title: 'AI check, live',
    sub: 'Each dot is one checked step. It fills as answers come in.',
    none: 'No steps checked yet.',
    aria(yes: number, no: number, unsure: number): string {
      return `AI check answers: ${yes} yes, ${no} no, ${unsure} unsure`
    },
    counts(yes: number, no: number, unsure: number): string {
      return `${yes} yes · ${no} no · ${unsure} unsure`
    },
    untested: 'Not tested against your marks yet ›',
    passed: 'Tested against your marks, it agrees ›',
    failed: 'Tested against your marks, it often disagrees ›',
    unknown: 'Trust not measured yet ›',
  },
} as const
