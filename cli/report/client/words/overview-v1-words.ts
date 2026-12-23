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
  calls: {
    meaning: 'Every recorded tool call, one dot each in the order they ran, coloured by its recorded result.',
    title: 'Every tool call',
    sub: 'One dot per call, in the order they ran.',
    latest: (shown: number, total: number): string => `The latest ${shown} of ${total} calls, in the order they ran.`,
    aria: (ok: number, fail: number, none: number): string => `Tool calls: ${ok} passed, ${fail} failed, ${none} with no result`,
    key: (r: 'ok' | 'fail' | 'none', n: number): string => `${r === 'ok' ? 'passed' : r === 'fail' ? 'failed' : 'no result'} ${n}`,
    line: (clock: string, tool: string, target: string): string => [clock, tool, target].filter(Boolean).join('   '),
    result(r: 'ok' | 'fail' | 'none', passed: number | null, failed: number | null): string {
      if (r === 'none') return 'no result recorded'
      if (passed !== null && failed !== null) return r === 'fail' ? `failed: ${failed} of ${passed + failed} tests` : `passed: ${passed} of ${passed + failed} tests`
      return r === 'fail' ? 'failed' : 'passed'
    },
    whichFail: (n: number, of: number): string => `${n} of ${of} failed calls. Hover any dot to see its call.`,
    hoverHint: 'Hover any dot to see its call. Click to open it.',
    noFails: 'No failed calls. Hover any dot to see its call.',
  },
  bigOutOf: 'out of 100',
  /** when the biggest loop takes under half the time, say so with its share instead of claiming "most" */
  doing: { 'Reads code': 'reading code', Plans: 'planning', 'Edits code': 'editing code', 'Runs tests': 'running tests', Fixes: 'fixing after a failure', Commits: 'committing' } as Record<string, string>,
  timeSentence(doing: string, pct: number): string {
    return pct >= 50 ? `Most of the agent's step time goes to ${doing}.` : `Its biggest share of the agent's step time goes to ${doing}, at ${pct}%.`
  },
  loopSentence(loop: string): string {
    return `Most of the agent's step time goes to one loop: ${loop}.`
  },
  /** the thin grey curve: a forward step that jumps over the steps between */
  skipNote(pairs: string[]): string {
    return `The thin grey curve goes forward: ${pairs.join(', ')}, skipping the steps between.`
  },
  stripTitle: 'What your agent actually does',
  stripSub: 'Each dot is one kind of step, in the order work happens. Bigger means more often. The red arc is where it goes back. Shares are of the agent\'s step time: logged time without waiting for your prompt or your answer.',
  stripAria: 'Process strip: the steps the agent takes, with arcs for going back',
  follows(step: string): string {
    return `usually after ${step}`
  },
  /** under a red dot: what made it red */
  whyRed(failed: number, wentBack: number, sharePct: number | null): string {
    const parts: string[] = []
    if (failed === 0 && wentBack === 0 && sharePct !== null) parts.push(`a large share: ${sharePct}% of the agent's step time`)
    if (failed > 0) parts.push(`${failed} failed`)
    if (wentBack > 0) parts.push(`went back ${wentBack} ${wentBack === 1 ? 'time' : 'times'}`)
    return parts.join(' · ')
  },
  noTime: 'not recorded',
  /** You ask is your time, so it has no share of the agent's step time */
  yourTime: 'your time',
  stepMeta(count: number, avg: string | null): string {
    return avg === null ? `${count} ${count === 1 ? 'time' : 'times'}` : `${count} · ${avg} each`
  },
  /** sharePct null: your time (You ask), not part of the agent's step time */
  stepAria(label: string, count: number, avg: string | null, sharePct: number | null, failed: number): string {
    const times = `${count} ${count === 1 ? 'time' : 'times'}`
    if (avg === null) return `${label}: ${times}, time not recorded, ${failed} failed`
    return `${label}: ${times}, about ${avg} each, ${sharePct === null ? "your time, not the agent's" : `${sharePct}% of the agent's step time`}, ${failed} failed`
  },
  /** recorded false: no time was recorded; sharePct null with time recorded: your time */
  tipBody(count: number, sharePct: number | null, failed: number, recorded = true): string {
    const share = !recorded ? 'time not recorded' : sharePct === null ? "your time, not the agent's" : `${sharePct}% of the agent's step time`
    return `${count} ${count === 1 ? 'time' : 'times'}, ${share}, ${failed} failed`
  },
  arcLabel(count: number): string {
    return `↺ ${count} ${count === 1 ? 'time' : 'times'}`
  },
  arcLabelShort(count: number): string {
    return `↺ ${count}`
  },
  openFlow: 'Open the full flow ›',
  /** go-backs too small to draw on the strip; Work draws every one */
  hiddenBacks(n: number): string {
    return `${n} smaller ${n === 1 ? 'go-back is' : 'go-backs are'} left out here.`
  },
  tableSummary: 'Show as a table',
  tableStepHead: ['Step', 'Times', 'Average', "Share of the agent's step time", 'Failed'],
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
