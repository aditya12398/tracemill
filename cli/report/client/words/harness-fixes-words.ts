/** Wording for Harness · Fixes. */
export const HARNESS_FIXES_WORDS = {
  question: 'Did this lesson earn its place?',
  emptyTitle: 'Fixes made from repeated mistakes',
  /** gapsCmd, guardsCmd: full commands */
  emptyBody: 'This page will list each fix made from a repeated mistake, and how it tested. Not in this version yet. See Gaps for now.',
  gapsLead: 'To list the mistakes that keep coming back, run:',
  guardsLead: 'For the guards that fit them, run:',
  railLabel: 'Fixes, in the order they were added',
  railMeta: (level: number, round: number | null): string => (round === null ? `level ${level}` : `level ${level} · round ${round}`),
  kinds: { 0: 'starting setting', 1: 'hint', 2: 'check', 3: 'guard or tool', 4: 'workflow' } as Record<number, string>,
  gained: (title: string, before: number, after: number, range: 'inside' | 'outside' | null): string =>
    `${title}: unseen tasks finished went from ${before}% to ${after}%${range ? `, ${range} the predicted range` : ''}.`,
  removed: (title: string, round: number | null, note: string): string =>
    `${title} was removed in round ${round ?? '?'}${note ? `: ${note}` : '.'}`,
  notMeasuredHeadline: (title: string): string => `${title}: not measured on unseen tasks yet.`,
  sub: (kind: string, level: number, kept: string, evidence: number): string =>
    `Level ${level}, a ${kind}. ${kept}.${evidence > 0 ? ` Built from ${evidence} recorded steps.` : ''}`,
  keptSince: (round: number | null): string => (round === null ? 'Not added to a round yet' : `Kept since round ${round}`),
  removedIn: (round: number | null): string => `Removed in round ${round ?? '?'}`,
  storyTitle: 'Its story',
  stages: { seen: 'seen', understood: 'understood', built: 'built', proven: 'proven', enforced: 'enforced', rejected: 'rejected', removed: 'removed' } as Record<string, string>,
  round: (n: number): string => `round ${n}`,
  codeTitle: 'The code',
  evidenceLine: (n: number, predicted: string): string => `${n > 0 ? `evidence: ${n} steps · ` : ''}prediction: ${predicted}`,
  measuredTitle: 'Predicted and measured',
  unseenLabel: 'Unseen tasks finished',
  predicted: (p: string): string => `Predicted: ${p}`,
  beforeLabel: (n: number): string => `${n}% before`,
  afterLabel: (n: number): string => `${n}% after`,
  unseenSample: (tasks: number, runs: number): string => `Unseen tasks: ${tasks} tasks × ${runs} runs`,
  seen: (lo: number, hi: number, tasks: number, runs: number): string => `Seen tasks: ${lo}–${hi}% · ${tasks} tasks × ${runs} runs`,
  undoTitle: 'Undo it',
  noUndo: 'Not installed, so there is nothing to undo.',
  undoNote: 'Removing it re-runs the check, so the curve shows what it was worth.',
  nextQuestion: 'Is the harness getting better overall?',
  nextLabel: 'Growth',
}
