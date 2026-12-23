/** Wording for the v0.9.3 Diagnostics · Files page. Owned by the files page agent. */
/** why a trouble signal is absent, per signal key; the files page names each one */
const MISSING_SIGNAL: Record<string, string> = {
  corrections: 'Corrections that name a file are not counted on this page yet. The Tasks page lists every correction with its prompt.',
}

export const FILES_V093_WORDS = {
  question: 'Which files give the agent trouble?',
  /** a problem lists only what this page counts: corrections only when they are counted */
  sub: (correctionsCounted: boolean): string =>
    `A touch is one tool call that names the file. A problem is a failed test, a tool error, a repeated failing step${correctionsCounted ? ', redone work or a correction on it' : ' or redone work'}. Ranked by problems per touch, once a file has 5 touches across 3 tasks.`,
  notAKind:
    'One failed test counts against every file edited since the last passing test, so a file can have more problems than touches. Reverts are listed for a file but not added to its problems.',
  panelTitle: 'What counts as a problem',
  allHistory: 'All history',
  last30Days: 'Last 30 days',
  colFile: 'File',
  legendBad: (each: number) => (each > 1 ? `problems, one tick per ${each}` : 'problems, one tick each'),
  legendTouches: (each: number) => (each > 1 ? `touches, one tick per ${each}` : 'touches, one tick each'),
  colPerTouch: 'Problems per touch',
  perTouchHint: 'Problems on this file divided by its touches.',
  stripLabel: (problems: number, touches: number) =>
    `${problems} ${problems === 1 ? 'problem' : 'problems'}, ${touches} ${touches === 1 ? 'touch' : 'touches'}`,
  touchHint: 'One logged step that names this file.',
  problemsHint: (correctionsCounted: boolean): string =>
    correctionsCounted
      ? 'Repeated failing steps, redone work, failed tests, tool errors and your corrections.'
      : 'Repeated failing steps, redone work, failed tests and tool errors.',
  averageHint: 'Problems per touch, over all ranked files.',
  averageText: (avg: string) => `Project average: ${avg} problems per touch.`,
  perTouchLabel: (avg: string) => `problems per touch, project average ${avg}`,
  timeLabel: 'of agent time on this file',
  timeHint: 'The time of all steps that touched this file.',
  tokensLabel: 'tokens on this file',
  tokensHint: 'Tokens on the steps that name this file.',
  tokensMissingHint: 'Tokens are logged per reply, not per step.',
  headline: (path: string, problems: number, touches: number, perTouch: string, ratio: string, avg: string) =>
    `${path}: ${problems} ${problems === 1 ? 'problem' : 'problems'} in ${touches} ${touches === 1 ? 'touch' : 'touches'}, ${perTouch} problems per touch, ${ratio} the project average of ${avg}.`,
  /** files whose problems per touch are the same at two decimals: named together, ranked by touches */
  tieHeadline: (files: Array<{ path: string; problems: number; touches: number }>, perTouch: string, ratio: string, avg: string) => {
    const join = (xs: string[]): string => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
    return `${join(files.map((f) => f.path))} tie at ${perTouch} problems per touch (${join(files.map((f) => `${f.problems} in ${f.touches}`))} touches), ${ratio} the project average of ${avg}.`
  },
  moreThanTwice: 'more than twice',
  close: 'close to',
  emptyHeadline: (n: number) => `${n} ${n === 1 ? 'file' : 'files'} touched, none ranked yet.`,
  emptyTitle: 'No file is ranked yet.',
  emptyBody: (n: number) =>
    `A file is ranked from 5 touches across 3 tasks. The ${n} files you touched are listed below with their counts.`,
  /** these are the file's own problem kinds, not the patterns Causes ranks */
  patternsTitle: 'What went wrong',
  noPatterns: 'No problems recorded for this file.',
  noSteps: 'No step references recorded for this pattern.',
  openCauses: 'What causes it ›',
  seeTasks: 'See these steps in Tasks ›',
  shownTitle: 'Shown, not ranked',
  lowCounts: (touches: number, tasks: number) => `${touches} ${touches === 1 ? 'touch' : 'touches'}, ${tasks} ${tasks === 1 ? 'task' : 'tasks'}`,
  moreFiles: (n: number) => `and ${n} more files ›`,
  footnote: 'This page counts the files named in tool calls. It does not read your code.',
  missing: (key: string) => MISSING_SIGNAL[key] ?? `${key} are not counted on this page yet.`,
  signals: {
    loops: 'Repeated failing steps',
    rework: 'Reworked edits',
    failedTests: 'Failed tests',
    toolErrors: 'Tool errors',
    corrections: 'Corrections naming it',
    reverts: 'Reverts',
  },
} as const
