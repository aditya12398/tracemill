/** Shared wording for the Harness tab. Each page agent adds its own words file; keep this one for the frame. */
export const HARNESS_WORDS = {
  tabLabel: 'Harness',
  sections: { growth: 'Growth', gaps: 'Gaps', fixes: 'Fixes', process: 'How it works now' },
  emptyTitle: 'Coming soon.',
  emptyBody: 'This tab will show whether your harness gets better from its own logs: first a run of your agent with no fixes added, then one point each time Tracemill adds a fix and tests it. This version does not run those tests, so nothing here is measured.',
  /** gapsCmd: the full command that lists repeated mistakes */
  emptyHint: (gapsCmd: string): string => `For now, ${gapsCmd} lists the mistakes that keep coming back. The sample shows what this tab will look like.`,
  seeSample: 'See this page with sample data ›',
  soon: 'Coming soon. This is what the page will show. Every number here is made up, and its commands do not work yet.',
  sampleTag: 'Sample data',
  recordedTag: 'Seen in your logs',
  demoTag: 'Sample project',
  liveTag: 'Live',
  notMeasured: 'Not measured yet',
}
