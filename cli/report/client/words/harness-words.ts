/** Shared wording for the Harness tab. Each page agent adds its own words file; keep this one for the frame. */
export const HARNESS_WORDS = {
  tabLabel: 'Harness',
  sections: { growth: 'Growth', gaps: 'Gaps', fixes: 'Fixes', process: 'How it works now' },
  emptyTitle: 'Not in this version yet.',
  emptyBody: 'This tab will show whether your harness gets better from its own logs: first a run of your agent with no fixes added, then one point each time Tracemill adds a fix and tests it. This version does not run those tests, so nothing here is measured.',
  /** gapsCmd: the full command that lists repeated mistakes */
  emptyHint: (gapsCmd: string): string => `For now, ${gapsCmd} lists the mistakes that keep coming back. The sample shows what this tab will look like.`,
  seeSample: 'See this page with sample data ›',
  sampleTag: 'Sample data',
  recordedTag: 'Seen in your logs',
  demoTag: 'Sample project',
  liveTag: 'Live',
  notMeasured: 'Not measured yet',
}
