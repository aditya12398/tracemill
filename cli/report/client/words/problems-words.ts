export type AllowedFrictionKind = 'permission_denial' | 'hook_block' | 'tool_error'
export type FindingCategory = 'all' | 'friction' | 'rework' | 'loop' | 'off_track' | 'high_cost'
export type GuardMode = 'off' | 'warn' | 'block'

export interface GuardSpec {
  id: string
  name: string
  description: string
  defaultMode: GuardMode
  fired7d: number
  overridden: number
  checkedNote: string
  tone: 'good' | 'warn' | 'bad'
}

export const ALLOWED_FRICTION_KINDS: readonly AllowedFrictionKind[] = [
  'permission_denial',
  'hook_block',
  'tool_error',
] as const

export const ALLOWED_FRICTION_SET = new Set<string>(ALLOWED_FRICTION_KINDS)

export const PROBLEMS_WORDS = {
  causes: {
    railTitle: 'Why it goes wrong',
    railSub: 'Failure modes found in your sessions',
    happenedTitle: 'What happened',
    openInTasks: 'Open all in Tasks ›',
    whyTitle: 'Why it happened, step by step',
    whySteps: [
      '1  What broke',
      '2  Direct cause',
      '3  Root cause',
      '4  Why it repeats',
      '5  What would stop it',
    ] as const,
    templateCost: 'Recording and counting cost 0 tokens. Written from a rule template — no model was called.',
    rerunLabel: 'Re-run this analysis',
    fixesTitle: 'How to fix it, most reliable first',
    rejectNote: 'Rejecting is recorded, so we stop suggesting it.',
    toolBadge: 'Use a tool',
    hookBadge: 'Use a hook',
    toolMeta: 'Always runs · no model call · standard tool',
    claudeMdMeta: 'Less reliable: it works only when Claude remembers it',
    guardMeta: 'Strict. Needs live guards, which are not built yet',
    empty: 'No failure modes recorded yet.',
    unclassifiedName: 'Unclassified',
    unclassifiedSummary: 'Recorded failure events with no matching failure mode rule.',
    lowConfLabel: 'low confidence',
    lowConfTitle: 'Unverified failure mode rule',
    lowConfFallback: 'This failure mode rule has not passed its 30-sample hand-check yet.',
  },
  findings: {
    sub: 'Found by a rule on each recorded event, not guessed. Every row names the tool, the command and why it was stopped.',
    retryNote: 'Retries are not counted as friction: no rule detects them.',
    zeroFriction: 'No friction events found in the selected sessions.',
    zeroFindings: 'No findings match this filter.',
    whyTitle: 'Why is this here?',
    whatItIs: 'What it is',
    howComputed: 'How it was computed',
    eventsBehind: 'Events behind it',
    openInTasks: 'Open in Tasks',
    auditTitle: 'Evidence audit',
    clearFilter: 'Clear filter',
    pageSize: 7,
    kindLabels: {
      permission_denial: 'Permission denial',
      hook_block: 'Hook block',
      tool_error: 'Tool error',
    } as Record<AllowedFrictionKind, string>,
    kindDescriptions: {
      permission_denial: 'The tool call was refused before it ran, because the command or action was not allowed.',
      hook_block: 'A configured hook stopped this call before it executed.',
      tool_error: 'The tool ran and returned an error instead of succeeding.',
    } as Record<AllowedFrictionKind, string>,
    kindRules: {
      permission_denial: 'Rule: event_type is friction with kind permission_denial. No threshold, no model.',
      hook_block: 'Rule: event_type is friction with kind hook_block. No threshold, no model.',
      tool_error: 'Rule: event_type is friction with kind tool_error. No threshold, no model.',
    } as Record<AllowedFrictionKind, string>,
    axisFilterLabels: {
      success: 'Success',
      reliability: 'Reliability',
      focus: 'Focus',
      efficiency: 'Efficiency',
      autonomy: 'Autonomy',
      quality: 'Quality',
    } as Record<string, string>,
    axisCategories: {
      success: ['friction', 'rework', 'loop'] as FindingCategory[],
      reliability: ['friction', 'loop'] as FindingCategory[],
      focus: ['rework', 'loop', 'off_track'] as FindingCategory[],
      efficiency: ['high_cost', 'loop'] as FindingCategory[],
      autonomy: ['friction'] as FindingCategory[],
      quality: ['rework', 'off_track'] as FindingCategory[],
    } as Record<string, FindingCategory[]>,
  },
  files: {
    sub: 'Ranked by trouble events per touch, with the raw count beside it. From file paths already in the log.',
    emptyRanked: 'No file has enough history to rank yet.',
    allHistory: 'All history',
    last30Days: 'Last 30 days',
    clickHint: 'Click any number to see the events behind it.',
    lowConfLegend: 'Low confidence: fewer than 3 sessions or 5 touches. Shown, not ranked.',
    highLegend: '0.40 or more per touch',
    midLegend: '0.20 to 0.39',
    reliableLabel: 'Reliable',
    lowConfLabel: 'Low confidence',
    scoreTitle: 'Where the score comes from',
    equalNote: 'Each signal counts equally for now. Time and tokens are shown, not scored.',
    openInTasks: 'Open in Tasks',
    footnote: 'Files counts files named in tool events. It does not read your code. Nothing is fixed for you in this version.',
    signals: [
      { key: 'loops', label: 'Loops' },
      { key: 'rework', label: 'Reworked edits' },
      { key: 'failedTests', label: 'Failed tests' },
      { key: 'toolErrors', label: 'Tool errors' },
      { key: 'corrections', label: 'Your corrections naming it' },
      { key: 'reverts', label: 'Reverts' },
    ] as const,
  },
  rules: {
    footer: 'Turn rules off or add your own under "rules" in ~/.claude/pipeline/process-config.json',
    guardsTitle: 'Guards',
    experimental: '● Experimental',
    guardsSub: 'They act while Claude works. Each one starts in Warn and only a rule proven on your logs can Block.',
    guardsFooter: 'Every block tells Claude why, so it does not retry the same call. Turn guards on or off with the command shown; Tracemill never turns one on for you.',
    builtIn: 'Built in',
    custom: 'Yours, from process-config.json',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const,
    defaultGuards: [
      {
        id: 'test-edited-after-fail',
        name: 'Test edited right after it failed',
        description: 'Fires when a test file changes before any source file after a failure.',
        defaultMode: 'warn',
        fired7d: 5,
        overridden: 1,
        checkedNote: 'Wrong in 1 of 38 cases',
        tone: 'warn',
      },
      {
        id: 'stall-25-calls',
        name: 'No edit, commit or passing test in 25 calls',
        description: 'Fires once the 25th call passes without progress.',
        defaultMode: 'warn',
        fired7d: 3,
        overridden: 0,
        checkedNote: 'Wrong in 2 of 21 cases',
        tone: 'warn',
      },
      {
        id: 'reanchor-after-compaction',
        name: 'Re-anchor after compaction',
        description: 'Runs at session start after a compaction.',
        defaultMode: 'warn',
        fired7d: 2,
        overridden: 0,
        checkedNote: 'Adds your current stage and task',
        tone: 'warn',
      },
      {
        id: 'pkill-self-match',
        name: 'pkill -f matches its own command',
        description: 'Stops a command that would end its own shell.',
        defaultMode: 'block',
        fired7d: 1,
        overridden: 0,
        checkedNote: 'Never wrong in 412 sessions',
        tone: 'good',
      },
      {
        id: 'git-push-no-remote',
        name: 'git push with no remote set',
        description: 'Stops a push that cannot reach anything.',
        defaultMode: 'block',
        fired7d: 0,
        overridden: 0,
        checkedNote: 'Never wrong in 412 sessions',
        tone: 'good',
      },
    ] as readonly GuardSpec[],
  },
} as const
