import { describe, expect, test } from 'bun:test'

import { ReportRouter } from './report-router'

describe('ReportRouter', () => {
  test('empty and unknown hashes default to overview', () => {
    expect(ReportRouter.parse('')).toEqual({ tab: 'overview', section: 'main' })
    expect(ReportRouter.parse('#')).toEqual({ tab: 'overview', section: 'main' })
    expect(ReportRouter.parse('#overview')).toEqual({ tab: 'overview', section: 'main' })
    expect(ReportRouter.parse('#does-not-exist')).toEqual({ tab: 'overview', section: 'main' })
  })

  test('parses every tab and section', () => {
    expect(ReportRouter.parse('#score')).toEqual({ tab: 'score', section: 'score' })
    expect(ReportRouter.parse('#score/benchmarks')).toEqual({ tab: 'score', section: 'benchmarks' })
    expect(ReportRouter.parse('#score/method')).toEqual({ tab: 'score', section: 'score', query: { more: 'method' } })
    expect(ReportRouter.parse('#work')).toEqual({ tab: 'work', section: 'flow' })
    expect(ReportRouter.parse('#work/flow')).toEqual({ tab: 'work', section: 'flow' })
    expect(ReportRouter.parse('#work/tasks')).toEqual({ tab: 'work', section: 'tasks' })
    expect(ReportRouter.parse('#work/paths')).toEqual({ tab: 'work', section: 'paths' })
    expect(ReportRouter.parse('#work/helpers')).toEqual({ tab: 'work', section: 'helpers' })
    expect(ReportRouter.parse('#problems')).toEqual({ tab: 'problems', section: 'mistakes' })
    expect(ReportRouter.parse('#problems/mistakes')).toEqual({ tab: 'problems', section: 'mistakes' })
    expect(ReportRouter.parse('#problems/growth')).toEqual({ tab: 'problems', section: 'growth' })
    expect(ReportRouter.parse('#problems/process')).toEqual({ tab: 'problems', section: 'process' })
    expect(ReportRouter.parse('#problems/stage')).toEqual({ tab: 'problems', section: 'stage' })
    expect(ReportRouter.parse('#problems/causes')).toEqual({ tab: 'problems', section: 'mistakes' })
    expect(ReportRouter.parse('#problems/evidence')).toEqual({ tab: 'problems', section: 'evidence' })
    expect(ReportRouter.parse('#problems/findings')).toEqual({ tab: 'problems', section: 'evidence' })
    expect(ReportRouter.parse('#problems/files')).toEqual({ tab: 'problems', section: 'files' })
    expect(ReportRouter.parse('#problems/rules')).toEqual({ tab: 'problems', section: 'evidence', query: { tag: 'rules' } })
    expect(ReportRouter.parse('#compare')).toEqual({ tab: 'compare', section: 'runs' })
    expect(ReportRouter.parse('#compare/setups')).toEqual({ tab: 'compare', section: 'setups' })
    expect(ReportRouter.parse('#compare/runs')).toEqual({ tab: 'compare', section: 'runs' })
    expect(ReportRouter.parse('#compare/cost')).toEqual({ tab: 'work', section: 'cost' })
    expect(ReportRouter.parse('#settings')).toEqual({ tab: 'score', section: 'judge' })
    expect(ReportRouter.parse('#settings/judge?more=how')).toEqual({ tab: 'score', section: 'judge', query: { more: 'how' } })
    expect(ReportRouter.moved('#settings/judge')).toBe('#score/judge')
    expect(ReportRouter.moved('#score/judge')).toBeNull()
    expect(ReportRouter.parse('#settings/thresholds')).toEqual({ tab: 'settings', section: 'thresholds' })
    expect(ReportRouter.parse('#settings/privacy')).toEqual({ tab: 'settings', section: 'privacy' })
    expect(ReportRouter.parse('#settings/access')).toEqual({ tab: 'settings', section: 'access' })
  })

  test('decodes ids with spaces and slashes and parses query params', () => {
    expect(ReportRouter.parse('#problems/files/src%2Fmy%20file.ts')).toEqual({
      tab: 'problems',
      section: 'files',
      id: 'src/my file.ts',
    })
    expect(ReportRouter.parse('#work/tasks?filter=loop&step=Runs%20tests')).toEqual({
      tab: 'work',
      section: 'tasks',
      query: { filter: 'loop', step: 'Runs tests' },
    })
    expect(ReportRouter.parse('#work/event/evt-42')).toEqual({ tab: 'work', section: 'event', id: 'evt-42' })
    expect(ReportRouter.parse('#work/step/Runs%20tests')).toEqual({ tab: 'work', section: 'step', id: 'Runs tests' })
    expect(ReportRouter.parse('#work/agent/a49572ea')).toEqual({ tab: 'work', section: 'agent', id: 'a49572ea' })
    expect(ReportRouter.parse('#problems/rules/test-before-commit')).toEqual({
      tab: 'problems',
      section: 'evidence',
      id: 'test-before-commit',
      query: { tag: 'rules' },
    })
  })

  test('survives malformed percent escapes without throwing', () => {
    expect(ReportRouter.parse('#work/step/%E0%A4%A').id).toBe('%E0%A4%A')
  })

  test('round-trips links cleanly', () => {
    expect(ReportRouter.link('overview')).toBe('#overview')
    expect(ReportRouter.link('score', 'benchmarks')).toBe('#score/benchmarks')
    expect(ReportRouter.link('problems', 'files', 'src/cart/checkout.py')).toBe('#problems/files/src%2Fcart%2Fcheckout.py')
    expect(ReportRouter.link('work', 'tasks', undefined, { filter: 'correction' })).toBe('#work/tasks?filter=correction')
  })
})
