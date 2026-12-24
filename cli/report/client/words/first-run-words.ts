/** Exact plain-word copy for Penpot board 25 (First run) and board 16 (Health banners). */
export const FIRST_RUN_WORDS = {
  heading: 'Nothing recorded for this project yet',
  subtitle:
    'Tracemill records while you work in Claude Code. Start a session in this folder and come back. The report builds itself when a session starts and ends.',
  stepsHeading: 'Do this now',
  steps: [
    'Open Claude Code in your project folder.',
    'Work as usual. Nothing to turn on, and no tokens are used to record.',
    'Refresh this page after your first session.',
  ],
  commandsHeading: 'Or look around first',
  commands: [
    {
      label: 'See the report with made-up data',
      command: () => 'npx tracemill@beta demo',
    },
    {
      label: 'Bring in past sessions Claude Code still has',
      command: () => 'npx tracemill@beta backfill .',
    },
    {
      label: 'Bring in a log from another tool',
      command: (caseName: string) => `npx tracemill@beta import <file> --case ${caseName.trim() || 'demo-shop'}`,
    },
  ],
  previewHeading: 'After a few sessions',
  preview: [
    'Overview: your score and what to fix first',
    'Score: how it is worked out',
    'Work: the flow of a task, step by step',
    'Troubleshoot: repeated mistakes, their fixes and the evidence',
    'Compare: before and after, and setups',
  ],
  footer:
    'Your steps are kept in a local database of trajectories, so you can look for patterns later.',
} as const

export const HEALTH_BANNER_WORDS = {
  demo: {
    title: 'Demo data',
    body: 'You are looking at a sample project. Nothing here is yours.',
    hint: 'Import my past sessions',
    command: 'npx tracemill@beta backfill .',
  },
  importing: {
    title: 'While importing',
    body: (done: number, total: number) =>
      `Importing ${done} of ${total} transcripts from this machine. Viewer stays usable.`,
  },
  logUnreadable: {
    title: 'Log unreadable',
    body: (path: string) => `${path} cannot be read. Fix: chmod 600 on that file, then reload.`,
  },
  dbUnreadable: {
    title: 'Scores and problems not read',
    body: (why: string) => `The saved results could not be opened (${why}). Empty scores and lists on these pages mean not read, not zero.`,
    command: 'npx tracemill@beta migrate',
  },
  recorderOff: {
    title: 'Recorder off',
    body: 'No events arrived in the last session. Run npx tracemill@beta doctor to turn it on.',
    command: 'npx tracemill@beta doctor',
  },
  logGap: {
    title: 'Gap in the log',
    body: (from: number, to: number) => `Events ${from} to ${to} are missing. Shown as a gap, never hidden.`,
  },
} as const
