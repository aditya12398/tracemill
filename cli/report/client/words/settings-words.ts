import type { ProcessConfig } from '../../../../hooks/process/config'
import type { JudgeDisplayRow } from '../../report-data'

export type ThresholdKey = keyof ProcessConfig['thresholds']

export interface ThresholdRowMeta {
  key: ThresholdKey
  label: string
  description: string
  kind: 'duration' | 'count' | 'thousands' | 'calls'
}

export const SETTINGS_WORDS = {
  breadcrumbRoot: '‹ Settings',
  judge: {
    breadcrumb: '‹ Settings, then AI check judge',
    heading: 'AI check: which judge is used',
    subtitle: 'This page shows the judge in use. To change it, run a command or edit the config file. The report picks the change up the next time it is built.',
    noLocalModel: 'No local model found. Set one up ›',
    columns: ['AI check', 'Licence', 'Where it runs', 'Cost', 'Tested on 30 samples'] as const,
    passAt: 29,
    passNote: 'passes (we want 29)',
    roughNote: 'rough (we want 29)',
    notTested: 'Not tested yet',
    hoverTitle: 'Tested on 30 steps you marked',
    hoverBody: 'You mark 30 steps once, from your own sessions. They are kept with the project name and task, and used to test every AI check. Mark yours: npx tracemill@beta judge mark',
    changeHeading: 'Change the judge:',
    slashCommand: '/tracemill judge claude',
    /** the same change in a terminal */
    terminalCommand: 'npx tracemill@beta config judge claude',
    inSession: 'Inside a Claude Code session:',
    inTerminal: 'In a terminal:',
    choicesNote: "The choices are off, claude, agy (Google's Antigravity command), local, hosted and endpoint; gemini and deepseek are ready-made hosted choices.",
    changeNote: 'Paste the first in a Claude Code session, or the second in a terminal. Either updates your config at once, with no restart.',
    confirmSendNote: 'Hosted and endpoint send steps off this machine, so they are set only in the terminal, with --confirm-send-data.',
    whyHeading: 'Why this matters',
    whyBody: 'A score is only as good as its AI check, so each one gets its own tested result and the score shows which one made it. The open models are Apache-2.0, so the checks can be reproduced by anyone. A model from a vendor can be added for a stronger result.',
    evalToolsLink: 'Send traces to open eval tools ›',
    evalToolsPlanned: 'Planned: DeepEval, MLflow and AgentEvals, through the OpenTelemetry trace format.',
    fallbackRows: [
      { id: 'local', name: 'Local open model', subtitle: 'Selene Mini 8B or Flow Judge 3.8B, through Ollama or LM Studio', licence: 'Apache-2.0', runsWhere: 'Your machine. Nothing leaves it.', cost: 'Free. Slower.', testedRight: null, testedOf: 30 },
      { id: 'claude', name: 'Your Claude', subtitle: 'Haiku by default', licence: 'Your Claude plan', runsWhere: 'Your steps go to Anthropic, as in normal use.', cost: 'About 1,200 tokens a step, at most 100,000 per report.', testedRight: null, testedOf: 30 },
      { id: 'hosted', name: 'Hosted AI check', subtitle: 'A vendor\'s model, with your own key', licence: 'Vendor terms', runsWhere: 'Step text goes to the vendor. Opt in.', cost: 'Vendor price. Fast.', testedRight: null, testedOf: 30 },
      { id: 'endpoint', name: 'Your own endpoint', subtitle: 'Any OpenAI-compatible server', licence: 'Your choice', runsWhere: 'Where you point it.', cost: 'Yours.', testedRight: null, testedOf: 30 },
    ] as JudgeDisplayRow[],
  },
  thresholds: {
    heading: 'Thresholds',
    subtitle: 'When something counts as a finding. Defaults suit most projects. Change one and the next report is built with it.',
    columns: ['Setting', 'Value', 'Default', ''] as const,
    resetLabel: 'Reset',
    howSavedHeading: 'How a change is saved',
    howSavedBody: 'The report cannot save settings, so each field here shows the command to set it. Paste it in a Claude Code session or a terminal. It writes process-config.json and the next build uses it.',
    rows: [
      { key: 'idleMs', label: 'Idle gap', description: 'A gap this long counts as waiting for you.', kind: 'duration' },
      { key: 'awayMs', label: 'Away gap', description: 'A longer gap means you had left. It is not counted as waiting.', kind: 'duration' },
      { key: 'loopCount', label: 'Repeat count', description: 'Runs of the same step in one task before it can be a repeated failing step.', kind: 'count' },
      { key: 'loopFailures', label: 'Repeat failures', description: 'How many of those runs must fail. 0 counts every repeat.', kind: 'count' },
      { key: 'costTokens', label: 'High cost: tokens', description: 'Token limit before a task is flagged as high cost.', kind: 'thousands' },
      { key: 'costMs', label: 'High cost: time', description: 'Time limit before a task is flagged as high cost.', kind: 'duration' },
      { key: 'tooFew', label: 'Too few tasks', description: 'Fewer tasks than this shows as "too few" when comparing.', kind: 'count' },
      { key: 'stallCalls', label: 'Stall', description: 'Tool calls with no edit, commit or passing test before Off track.', kind: 'calls' },
    ] as ThresholdRowMeta[],
  },
  privacy: {
    heading: 'Privacy and data',
    subtitle: 'Your logs stay on your machine. Two things can leave it: steps for the AI check, and instruction files for the one setup question (asked once: may Claude Haiku read your CLAUDE.md and similar instruction files to learn the stages of your work?). Both are listed below with how to switch them off.',
    contentStatus: (on: boolean): string => on
      ? 'Your prompts and the agent\'s replies are always recorded, cut to 200 characters. Content capture does not change that. Content capture is a setting that keeps two more things: why a hook or a permission prompt stopped a call, and prompt text in answers when you or an agent asks Tracemill about past steps. Content capture is on now. To turn it off, set "content": false under "signals" in ~/.claude/pipeline/process-config.json.'
      : 'Your prompts and the agent\'s replies are always recorded, cut to 200 characters. Content capture does not change that. Content capture is a setting that keeps two more things: why a hook or a permission prompt stopped a call, and prompt text in answers when you or an agent asks Tracemill about past steps. Content capture is off now, so those two are left out. To turn it on, set "content": true under "signals" in ~/.claude/pipeline/process-config.json.',
    /** allowCmd and runCmd are full terminal commands */
    gateNote: (allowCmd: string, runCmd: string): string => `With Your Claude or agy as the AI check, steps go only to the company whose agent recorded them: Claude Code steps to Anthropic, steps from Google's agy command (Antigravity) to Google. Any other pairing waits for your yes, and steps it holds back show as not checked. To allow it, then check them: ${allowCmd}, then ${runCmd}. A hosted AI check or your own endpoint sends nothing until you save a yes with --confirm-send-data.`,
    recordedHeading: 'What is recorded',
    recorded: [
      'Tool name and the first two words of a command, such as git commit',
      'File paths, up to 10 per event',
      'Outcome, the kind of error in one word, test pass and fail counts',
      'Token counts, duration, time',
      'Agent type, model, task name, git branch',
      'Moves from one stage of work to the next, such as Plan to Build; commits and their subjects; the choices you made when asked',
      "Your prompts, the agent's replies, and the questions it asked you with your answer, each cut to 200 characters",
      'What the agent said a step was for, cut to 200 characters',
      'Why a hook or a permission stopped a call, cut to 200 characters, only when content capture is on',
    ],
    notRecordedHeading: 'What is not recorded',
    notRecorded: [
      'File contents',
      'Command output and error text. Only its kind is kept, such as network or timeout',
      'Thinking text. Only its length is kept, unless you set "thinking": true under "signals" in ~/.claude/pipeline/process-config.json',
      'Secrets in common shapes are replaced with [redacted]. It does not catch every secret, so read a report before you share it.',
    ],
    whereHeading: 'Where it lives',
    where: [
      '~/.claude/pipeline/events/<project>/',
      'Reports and pages: readable by your user only',
      'Old logs rotate at 50 MB, keeping five',
      'Saved groups stay in your browser',
    ],
    sentHeading: 'Sent anywhere?',
    sentColumns: ['What', 'What is sent, and to where', 'When', 'Turn it off'] as const,
    sentRows: [
      ['Recording and viewing', 'Nothing. No model and no network.', 'Always', [], 'Nothing leaves, so there is nothing to turn off.'],
      ['Setup question (once, if you say yes)', 'Instruction files only, no logs or code, to Claude Haiku through your Claude Code session', 'Once, when you say yes', [], 'Answer no when it asks. It asks once.'],
      ['AI check, Your Claude', 'Up to 8 recent steps per task go to Anthropic through your own claude -p: for each: its stage, tool, first two words of the command, up to 10 file paths and the outcome, plus the task type, steps and failures so far, any failure mode or friction the rules found, and the task goal cut to 200 characters. All of it redacted', 'When a report is built, including at session start and end. Within a token budget', ['tracemill config judge off'], ''],
      ['AI check, local model or own endpoint', 'The same steps stay on your machine, or go to the address you set; an address off this machine sends nothing until you save a yes with --confirm-send-data', 'When a report is built', ['tracemill config judge off'], ''],
      ['AI check, hosted', "The same steps go to the vendor you chose. Nothing is sent until you save a yes with --confirm-send-data", 'When a report is built', ['tracemill config judge off'], ''],
    ] as ReadonlyArray<readonly [string, string, string, readonly string[], string]>,
    /** one line under the table: whether the AI check runs now */
    judgeNow: (label: string | null): string => label === null ? 'The AI check is off now, so no steps leave this machine for it.' : `The AI check is on now: ${label}.`,
    yourDataHeading: 'Your data',
    deleteLabel: 'Delete one project',
    exportAllLabel: 'Export your steps as CSV (set --format to xes or md for those)',
    exportTextLabel: 'Include prompts and commands in an export',
  },
  access: {
    heading: 'Agent access and trajectories',
    subtitle: 'Let your coding agent read the facts in this report, and see where your trajectories are kept. Everything here is read-only. It cannot change your settings.',
    dbHeading: 'Where your trajectories are kept',
    dbBody: 'A trajectory is the step-by-step record of what the model did. Keeping them in one local database lets you find patterns across sessions and debug how the work went.',
    whereLabel: 'Where',
    whereValue: '~/.claude/pipeline/ (local, your user only)',
    sizeLabel: 'Size',
    holdsLabel: 'Holds',
    importedLabel: 'Imported from 0.8.0',
    importedYes: 'Yes, with a backup taken first',
    importedNo: 'No',
    notBuiltYet: 'not built yet',
    dbMissingNote: 'Your trajectories are not indexed yet. To index them, run',
    stepThroughLink: 'Step through a trajectory ›',
    stepThroughPlanned: 'Not built yet. Will search by failure mode or file, bundle a failure, export to the open trace format.',
    cliHeading: 'Ask from the command line',
    mcpHeading: 'Connect your agent (MCP)',
    mcpNote: 'Not in this version yet. Until then your agent can run the queries above in a terminal: they read score, failures, hotspots and steps, and never change config.',
    footer: 'Prompts and thinking are included only if you turned on content capture. A failed query never stops your session.',
  },
} as const
