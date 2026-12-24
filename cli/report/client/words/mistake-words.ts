/** Stage notes of one mistake's story. Fixed text filled with recorded values; no model writes any of it. */
export const MISTAKE_WORDS = {
  flagged: (tasks: number, first: string, last: string): string =>
    `Flagged in ${MISTAKE_WORDS.tasks(tasks)}. ${first === last ? `On ${first}.` : `First ${first}, last ${last}.`}`,
  /** the report holds only part of this mistake's steps, so its first date is not the first occurrence */
  flaggedShown: (tasks: number | null, first: string, last: string): string =>
    `${tasks === null ? '' : `Flagged in ${MISTAKE_WORDS.tasks(tasks)}. `}First seen in the shown window ${first}${first === last ? '' : `, last ${last}`}.`,
  flaggedTasks: (tasks: number): string => `Flagged in ${MISTAKE_WORDS.tasks(tasks)}.`,
  flaggedUndated: (steps: number): string => `Flagged on ${steps} ${steps === 1 ? 'step' : 'steps'}.`,
  seenTimes: (times: number, tasks: number): string => `Seen ${times} ${times === 1 ? 'time' : 'times'} in ${MISTAKE_WORDS.tasks(tasks)}.`,
  tasks: (n: number): string => `${n} ${n === 1 ? 'task' : 'tasks'}`,
  whyUnknown: 'Why it happens is not known yet.',
  offered: (title: string): string => `Offered: ${title}`,
  planned: (title: string): string => `Planned: ${title}`,
  couldHelp: (advice: string): string => `Could help: ${advice}`,
  built: (title: string): string => `Built: ${title}`,
  noFix: 'No fix yet.',
  notTested: 'Not tested yet.',
  verdict: { fewer: 'Fewer steps since the rule', more: 'More steps since the rule', same: 'No change since the rule' },
  rates: (verdict: string, before: number, beforeTasks: number, after: number, afterTasks: number): string =>
    `${verdict}: ${before} per 100 tasks in ${MISTAKE_WORDS.tasks(beforeTasks)} before, ${after} in ${afterTasks} since.`,
  /** the rule that was tested, by its own words, then what is known of it */
  ofRule: (rule: string, ...lines: string[]): string => [`Tested the rule “${rule.trim().replace(/\.$/, '')}”.`, ...lines].join(' '),
  notCause: 'It came after the rule. That does not show the rule caused it.',
  fewTasks: (before: number, after: number, needed: number): string =>
    `Not measured: ${MISTAKE_WORDS.tasks(before)} before the rule and ${after} since, ${needed} needed on each side.`,
  uncountable: 'Not measured: Tracemill cannot count this one yet.',
  unseen: (mean: number, lo: number, hi: number, tasks: number, runs: number): string =>
    `Unseen tasks finished: ${mean}%, range ${lo}–${hi}%, ${tasks} tasks × ${runs} runs.`,
  unseenMissing: 'Not measured on unseen tasks yet.',
  kept: (title: string): string => `Kept: ${title}`,
  removed: (title: string): string => `Removed: ${title}`,
  rejected: (title: string): string => `Rejected: ${title}`,
  onTrial: (title: string): string => `Not kept yet: ${title}`,
  notKept: 'Not kept yet.',
}
