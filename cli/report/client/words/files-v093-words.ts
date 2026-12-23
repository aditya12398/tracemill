/** Wording for the v0.9.3 Diagnostics · Files page. Owned by the files page agent. */
/** why a trouble signal is absent, per signal key; the files page names each one */
const MISSING_SIGNAL: Record<string, string> = {
  corrections: 'Corrections that name a file are not counted on this page yet. The Tasks page lists every correction with its prompt.',
}

export const FILES_V093_WORDS = {
  question: 'Which files bring the agent the most trouble?',
  /** trouble lists only what this page counts: corrections only when they are counted */
  sub: (correctionsCounted: boolean): string =>
    `A touch is one tool call that names the file. Trouble is a failed test, a tool error, a repeated failing step, redone work${correctionsCounted ? ' or a correction on it' : ''}. Ranked by trouble per touch, once a file has 5 touches across 3 tasks.`,
  allHistory: 'All history',
  last30Days: 'Last 30 days',
  colFile: 'File',
  colTouches: 'Touches, one tick each',
  colTouchesK: (k: number) => `Touches, one tick per ${k} touches`,
  colPerTouch: 'Trouble per touch',
  /** shown when there are too few files to draw the average line */
  averageText: (avg: string) => `Project average: ${avg} trouble per touch.`,
  headline: (path: string, trouble: number, touches: number, perTouch: string, ratio: string, avg: string) =>
    `${path} had trouble in ${trouble} of its ${touches} touches (${perTouch} per touch), ${ratio} the project average of ${avg}.`,
  /** files whose trouble per touch is the same at two decimals: named together, ranked by touches */
  tieHeadline: (files: Array<{ path: string; trouble: number; touches: number }>, perTouch: string, ratio: string, avg: string) => {
    const join = (xs: string[]): string => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
    return `${join(files.map((f) => f.path))} tie at ${perTouch} trouble per touch (${join(files.map((f) => `${f.trouble} of ${f.touches}`))} touches), ${ratio} the project average of ${avg}.`
  },
  moreThanTwice: 'more than twice',
  close: 'close to',
  emptyHeadline: (n: number) => `${n} ${n === 1 ? 'file' : 'files'} touched, none ranked yet.`,
  emptyTitle: 'No file is ranked yet.',
  emptyBody: (n: number) =>
    `A file is ranked from 5 touches across 3 tasks. The ${n} files you touched are listed below with their counts.`,
  /** these are the file's own trouble kinds, not the patterns Causes ranks */
  patternsTitle: 'Trouble on this file',
  noPatterns: 'No patterns recorded for this file.',
  noSteps: 'No step references recorded for this pattern.',
  onThisFile: (time: string, tokens: string | null) =>
    tokens === null ? `On this file: ${time} of agent time. Tokens are not counted per file.` : `On this file: ${time} of agent time, ${tokens} tokens.`,
  openCauses: 'Causes ranks the patterns behind trouble across the project ›',
  seeTasks: 'See these steps in Tasks ›',
  shownTitle: 'Shown, not ranked',
  lowCounts: (touches: number, tasks: number) => `${touches} ${touches === 1 ? 'touch' : 'touches'}, ${tasks} ${tasks === 1 ? 'task' : 'tasks'}`,
  moreFiles: (n: number) => `and ${n} more files ›`,
  footnote: 'This page counts the files named in tool calls. It does not read your code.',
  missing: (key: string) => MISSING_SIGNAL[key] ?? `${key} are not counted on this page yet.`,
  nextQuestion: 'What exactly was flagged?',
  nextLabel: 'Evidence',
  signals: {
    loops: 'Repeated failing steps',
    rework: 'Reworked edits',
    failedTests: 'Failed tests',
    toolErrors: 'Tool errors',
    corrections: 'Corrections naming it',
    reverts: 'Reverts',
  },
} as const
