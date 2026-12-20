import { describe, expect, test } from 'bun:test'

import { SearchPopover } from './search-popover'
import { DemoData } from '../../demo/demo-data'
import type { ReportData } from '../report-data'

const demo = DemoData.build()
const minimalData = {
  caseName: demo.caseName,
  periodLabel: 'last 30 days',
  generatedAt: 0,
  cliPath: 'cli/main.ts',
  eventsRoot: '/tmp/events',
  pipelineDir: '/tmp/pipeline',
  events: demo.events,
  config: demo.config,
  dismissed: [],
  truncated: null,
  score: null,
  scoresByMode: { build: null, fix: null, research: null, ops: null },
  scoresByScope: { session: {}, week: {} },
  usualScore: null,
  hotspots: { all: { case_name: demo.caseName, window: 'all', generatedAt: 0, totalFiles: 0, rankedFiles: 0, files: [], signalsMissing: [] }, d30: { case_name: demo.caseName, window: '30d', generatedAt: 0, totalFiles: 0, rankedFiles: 0, files: [], signalsMissing: [] } },
  failures: { kind: 'failures', columns: [], rows: [], total: 0, cut: false, note: null, content: 'off', notices: [] },
  failureModes: [],
  benchmarks: null,
  judge: { active: 'claude', activeLabel: 'Your Claude (Haiku)', localFound: null, rows: [], tokensUsed: 0 },
  dbStats: null,
  health: undefined,
  demo: true,
  evidenceAudit: { shown: 0, total: 0, missing: [] },
  contentOn: false,
} as ReportData

describe('SearchPopover', () => {
  test('empty query returns no hits', () => {
    expect(SearchPopover.matches('   ', minimalData, demo.events)).toEqual([])
  })

  test('matches prompt, command, and file only within chosen events', () => {
    const chosenSession = demo.events[0].session_id
    const subset = demo.events.filter((e) => e.session_id === chosenSession)
    const hits = SearchPopover.matches('test', minimalData, subset)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.length).toBeLessThanOrEqual(30)
    expect(hits.every((h) => subset.some((e) => e.id === h.eventId))).toBe(true)
  })

  test('keeps hostile HTML text literal in hit labels', () => {
    const hostile = { ...demo.events[0], id: 'h-1', intent: '<script>alert(1)</script> boom' }
    const hits = SearchPopover.matches('boom', minimalData, [hostile])
    expect(hits.length).toBe(1)
    expect(hits[0].text).toContain('<script>alert(1)</script>')
  })
})
