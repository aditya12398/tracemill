import { describe, expect, test } from 'bun:test'

import { ReportRouter } from './report-router'

describe('RouteRedirects', () => {
  const moved = (hash: string) => ReportRouter.parse(hash)

  test('old routes redirect with id and query', () => {
    expect(moved('#problems/causes/loop')).toEqual({ tab: 'problems', section: 'mistakes', id: 'loop' })
    expect(moved('#harness/gaps')).toEqual({ tab: 'problems', section: 'mistakes', query: { state: 'all' } })
    expect(moved('#harness/fixes/fix%201')).toEqual({ tab: 'problems', section: 'mistakes', id: 'fix 1' })
    expect(moved('#harness/growth')).toEqual({ tab: 'problems', section: 'growth' })
    expect(moved('#harness/process')).toEqual({ tab: 'problems', section: 'process' })
    expect(moved('#harness/stage/Runs%20tests')).toEqual({ tab: 'problems', section: 'stage', id: 'Runs tests' })
    expect(moved('#problems/findings?kind=loop')).toEqual({ tab: 'problems', section: 'evidence', query: { tag: 'loop' } })
    expect(moved('#problems/rules')).toEqual({ tab: 'problems', section: 'evidence', query: { tag: 'rules' } })
    expect(moved('#score/method')).toEqual({ tab: 'score', section: 'score', query: { more: 'method' } })
    expect(moved('#compare/cost')).toEqual({ tab: 'work', section: 'cost' })
  })

  test('old routes keep their other query values', () => {
    expect(moved('#harness/gaps?sample=1')).toEqual({ tab: 'problems', section: 'mistakes', query: { sample: '1', state: 'all' } })
    expect(moved('#problems/findings?axis=focus&kind=loop')).toEqual({ tab: 'problems', section: 'evidence', query: { axis: 'focus', tag: 'loop' } })
    expect(moved('#problems/causes/loop?sample=1')).toEqual({ tab: 'problems', section: 'mistakes', id: 'loop', query: { sample: '1' } })
  })

  test('old addresses with nothing picked land on the page that took their place', () => {
    expect(moved('#problems/causes')).toEqual({ tab: 'problems', section: 'mistakes' })
    expect(moved('#problems/findings')).toEqual({ tab: 'problems', section: 'evidence' })
    expect(moved('#problems/findings?axis=focus')).toEqual({ tab: 'problems', section: 'evidence', query: { axis: 'focus' } })
    expect(moved('#harness')).toEqual({ tab: 'problems', section: 'mistakes', query: { state: 'all' } })
  })

  test('routes outside the map stay as they are', () => {
    expect(moved('#compare/runs')).toEqual({ tab: 'compare', section: 'runs' })
  })
})
