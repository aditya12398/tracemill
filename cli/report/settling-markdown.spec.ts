import { expect, test } from 'bun:test'

import { makeReportFixture } from './fixtures/report-fixture'
import { FactFormat } from './facts/fact-format'
import { ReportFacts } from './facts/report-facts'
import { ReportMarkdown } from './report-markdown'
import { SettlingMarkdown } from './settling-markdown'
import type { ReportData } from './report-data'
import type { TaskSettling } from './task-settling'

const settling: TaskSettling = {
  counts: { mark: 2, logs: 7, judge: 1, open: 3 }, by: {}, judged: 9, marked: { sure: 30, needed: 30 },
  test: { right: 28, of: 30, low: 0.787, high: 0.982 }, standing: 'passed',
  disagreements: [{ taskId: 's/T-1', request: 'a | b', decidedBy: 'mark', decided: 'not_done', judge: 'done', evidenceStepId: 'e1' }],
}
function report(tasks: TaskSettling | undefined): ReportData {
  const d = makeReportFixture()
  const score = d.score!
  const axes = score.axes.map((a) => (a.axis === 'success' && tasks !== undefined ? { ...a, settled: { counts: tasks.counts, disagreements: [] } } : a))
  return { ...d, score: { ...score, axes }, judge: { ...d.judge, tasks } }
}
const facts = (tasks: TaskSettling | undefined) => {
  const d = report(tasks)
  return ReportFacts.byId(ReportFacts.compute(ReportFacts.inputOf(d, d.events)))
}

test('the Markdown report says who decided, how the judge did and where it disagrees', () => {
  const md = ReportMarkdown.build(report(settling))
  expect(md).toContain('your marks 2, the logs 7, the judge 1, not settled 3 (of 13 tasks)')
  expect(md).toContain('28 of 30 right on tasks you marked, 79% to 98% right at 95% confidence: passed')
  expect(md).toContain('| `s/T-1` | a \\| b | your mark | not done | done | `e1` |')
  expect(md).toMatch(/\| Success \|.*\| your marks \+ logs \+ judge \|/)
})

test('with only the logs used the trust word stays, and nothing is said about disagreements', () => {
  const md = ReportMarkdown.build(report({ ...settling, counts: { mark: 0, logs: 9, judge: 0, open: 0 }, disagreements: [], judged: 0, test: null, standing: 'untested' }))
  expect(md).toMatch(/\| Success \|.*\| counted \|/)
  expect(md).not.toContain('disagrees')
  expect(SettlingMarkdown.trust(undefined)).toBeNull()
})

test('marks that could not be read are said, and no count is given', () => {
  const broken = { ...settling, counts: { mark: 0, logs: 0, judge: 0, open: 13 }, marksError: 'task-marks.json is not valid' }
  const md = ReportMarkdown.build(report(broken))
  expect(md).toContain('could not be read: task-marks.json is not valid')
  expect(md).not.toContain('Who decided')
  expect(facts(broken).get('settled.logs')!.value).toBeNull()
})

test('the counts are report facts over the scored tasks; not worked out is not measured, never 0', () => {
  const f = facts(settling)
  expect((['mark', 'logs', 'judge', 'open', 'disagreements'] as const).map((k) => [f.get(`settled.${k}`)!.value, f.get(`settled.${k}`)!.n])).toEqual([[2, 13], [7, 13], [1, 13], [3, 13], [1, 9]])
  expect(f.get('settled.mark')!.base).toBe('scoredTasks')
  for (const k of ['mark', 'open', 'disagreements'] as const) expect(FactFormat.figure(facts(undefined).get(`settled.${k}`)!)).toBe('not measured')
  expect(facts({ ...settling, judged: 0, disagreements: [] }).get('settled.disagreements')!.value).toBeNull()
})
